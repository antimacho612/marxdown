use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State, Window};

use crate::asset;
use crate::dir;
use crate::document::encoding::Encoding;
use crate::document::{self, DocumentPayload, SaveResult, WriteRequest};
use crate::error::{CoreError, CoreResult};
use crate::fsops;
use crate::marp_themes;
use crate::scope;
use crate::settings;
use crate::state::AppState;
use crate::store::{self, RecentEntry};
use crate::tab_drag::{GhostColors, TabDrag};
use crate::themes;
use crate::trace::Mark;
use crate::watch::FileWatcher;

#[tauri::command]
pub fn read_document(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
    encoding: Option<Encoding>,
) -> CoreResult<DocumentPayload> {
    let payload = document::read(Path::new(&path), encoding)?;
    // NOTE: Tauri 本体の asset プロトコルスコープにも加えないと、`resolve_asset` を通っても配信が 403 になる。
    if let Some(parent) = Path::new(&payload.meta.path).parent() {
        state.allow_asset_root(parent.to_path_buf());
        let _ = app.asset_protocol_scope().allow_directory(parent, true);
    }
    Ok(payload)
}

#[tauri::command]
pub fn write_document(
    watcher: State<'_, FileWatcher>,
    req: WriteRequest,
) -> CoreResult<SaveResult> {
    let result = document::write(&req)?;
    // 記録しないと、自分の保存を外部変更として検出し再読み込みする。
    if matches!(result, SaveResult::Saved { .. }) {
        watcher.note_self_write(Path::new(&req.path));
    }
    Ok(result)
}

#[tauri::command]
pub fn write_asset(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    document_path: String,
    extension: String,
    data: Vec<u8>,
) -> CoreResult<String> {
    let directory = state
        .settings_snapshot()
        .values
        .editor_paste_image_directory;
    let saved = asset::save(&document_path, &directory, &extension, &data)?;

    if let Some(dir) = saved.absolute.parent() {
        state.allow_asset_root(dir.to_path_buf());
        let _ = app.asset_protocol_scope().allow_directory(dir, true);
    }
    Ok(saved.relative)
}

#[tauri::command]
pub fn resolve_asset(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    href: String,
    base_dir: String,
) -> CoreResult<String> {
    if href.contains('\0') {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    let base = PathBuf::from(&base_dir);
    let candidate = if Path::new(&href).is_absolute() {
        PathBuf::from(&href)
    } else {
        base.join(&href)
    };

    let mut roots = state.asset_roots();
    if let Ok(b) = dunce::canonicalize(&base) {
        if !roots.contains(&b) {
            roots.push(b);
        }
    }

    let resolved = match scope::resolve_within(&roots, &candidate) {
        Ok(resolved) => resolved,
        Err(out) => scope::resolve_in_dirs(&state.image_dirs(), &candidate).map_err(|_| out)?,
    };
    if let Some(parent) = resolved.parent() {
        let _ = app.asset_protocol_scope().allow_directory(parent, true);
    }
    Ok(resolved.display().to_string())
}

#[tauri::command]
pub fn list_dir(
    state: State<'_, AppState>,
    path: String,
    root: String,
) -> CoreResult<Vec<dir::DirEntry>> {
    if path.contains('\0') {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    dir::list(
        &state.asset_roots(),
        Path::new(&path),
        &exclude_of(&state, &root),
    )
}

/// 基点を正規化できない場合は、名前だけで判定する。
fn exclude_of(state: &AppState, root: &str) -> dir::Exclude {
    let base = dunce::canonicalize(root).ok();
    dir::Exclude::new(&state.exclude_patterns(), base.as_deref())
}

/// 利用者が明示的に許可する操作のため、スコープ検証を行わない（ADR-0006）。
/// symlink の解決先を許可するため、canonicalize は必ず通す。
#[tauri::command]
pub fn allow_image_dir(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    href: String,
    base_dir: String,
) -> CoreResult<String> {
    if href.contains('\0') {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    let base = PathBuf::from(&base_dir);
    let candidate = if Path::new(&href).is_absolute() {
        PathBuf::from(&href)
    } else {
        base.join(&href)
    };

    let resolved = dunce::canonicalize(&candidate)
        .map_err(|_| CoreError::NotFound(candidate.display().to_string()))?;
    if !resolved.is_file() {
        return Err(CoreError::InvalidArgument(resolved.display().to_string()));
    }
    let Some(dir) = resolved.parent() else {
        return Err(CoreError::InvalidArgument(resolved.display().to_string()));
    };

    state.allow_image_dir(dir.to_path_buf());
    let _ = app.asset_protocol_scope().allow_directory(dir, false);
    Ok(resolved.display().to_string())
}

#[tauri::command]
pub fn list_files(
    state: State<'_, AppState>,
    path: String,
    extensions: Vec<String>,
) -> CoreResult<dir::FileList> {
    if path.contains('\0') {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    dir::list_files(
        &state.asset_roots(),
        Path::new(&path),
        &extensions,
        &exclude_of(&state, &path),
    )
}

#[tauri::command]
pub fn list_tree(
    state: State<'_, AppState>,
    path: String,
    root: String,
) -> CoreResult<dir::DirTree> {
    if path.contains('\0') {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    dir::tree(
        &state.asset_roots(),
        Path::new(&path),
        &exclude_of(&state, &root),
    )
}

#[tauri::command]
pub async fn pick_file(window: Window) -> CoreResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;

    // NOTE: コールバックは UI スレッドで実行されるため、ブロックしない `try_send` を使う。
    let (tx, mut rx) = tauri::async_runtime::channel(1);

    window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("Markdown", &["md", "markdown"])
        .add_filter(crate::i18n::text().all_files, &["*"])
        .pick_file(move |picked| {
            let _ = tx.try_send(picked);
        });

    let Some(Some(picked)) = rx.recv().await else {
        return Ok(None);
    };

    let path = picked
        .into_path()
        .map_err(|e| CoreError::InvalidArgument(e.to_string()))?;
    Ok(Some(document::canonicalize(&path)?.display().to_string()))
}

/// NOTE: `list_dir` のスコープ検証と表記を揃えるため、正規化したパスを返す。
#[tauri::command]
pub async fn pick_folder(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    window: Window,
) -> CoreResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;

    let (tx, mut rx) = tauri::async_runtime::channel(1);

    window
        .dialog()
        .file()
        .set_parent(&window)
        .pick_folder(move |picked| {
            let _ = tx.try_send(picked);
        });

    let Some(Some(picked)) = rx.recv().await else {
        return Ok(None);
    };

    let path = picked
        .into_path()
        .map_err(|e| CoreError::InvalidArgument(e.to_string()))?;
    let resolved =
        dunce::canonicalize(&path).map_err(|_| CoreError::NotFound(path.display().to_string()))?;

    state.allow_asset_root(resolved.clone());
    let _ = app.asset_protocol_scope().allow_directory(&resolved, true);
    Ok(Some(resolved.display().to_string()))
}

/// 保存先がまだ存在しないことがあるため、正規化せずに返す。
#[tauri::command]
pub async fn pick_save_path(
    window: Window,
    state: State<'_, AppState>,
    suggested: Option<String>,
) -> CoreResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;

    let (tx, mut rx) = tauri::async_runtime::channel(1);

    let mut dialog = window
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("Markdown", &["md", "markdown"])
        .add_filter(crate::i18n::text().all_files, &["*"]);

    if let Some(hint) = suggested.as_deref() {
        let path = Path::new(hint);
        if let Some(dir) = path.parent() {
            dialog = dialog.set_directory(dir);
        }
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            dialog = dialog.set_file_name(name);
        }
    }

    dialog.save_file(move |picked| {
        let _ = tx.try_send(picked);
    });

    let Some(Some(picked)) = rx.recv().await else {
        return Ok(None);
    };

    let path = picked
        .into_path()
        .map_err(|e| CoreError::InvalidArgument(e.to_string()))?;

    if let Some(parent) = path.parent() {
        state.allow_asset_root(parent.to_path_buf());
    }

    Ok(Some(path.display().to_string()))
}

#[tauri::command]
pub fn window_minimize(window: Window) {
    let _ = window.minimize();
}

#[tauri::command]
pub fn window_toggle_maximize(window: Window) {
    let _ = if window.is_maximized().unwrap_or(false) {
        window.unmaximize()
    } else {
        window.maximize()
    };
}

#[tauri::command]
pub fn window_close(window: Window) {
    let _ = window.close();
}

#[tauri::command]
pub fn window_is_maximized(window: Window) -> bool {
    window.is_maximized().unwrap_or(false)
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Position {
    pub x: f64,
    pub y: f64,
}

/// NOTE: Windows では、同期コマンドの中でウィンドウを生成すると WebView2 がデッドロックする（`WebviewWindowBuilder::build` の Known issues）。
/// そのため async にする。
#[tauri::command]
pub async fn open_satellite(
    window: Window,
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    paths: Vec<String>,
    mode: Option<crate::cli::ViewMode>,
    transfer: Option<u64>,
    position: Option<Position>,
) -> CoreResult<String> {
    let source = app.get_webview_window(window.label());

    let placement = match position {
        Some(at) => Some(drop_placement(source.as_ref(), at)),
        None => source.as_ref().and_then(crate::window::cascade_from),
    };

    crate::open_satellite(&app, &state, paths, mode, transfer, placement)
        .map_err(|e| CoreError::Io(format!("ウィンドウを作れなかった: {e}")))
}

/// NOTE: 最大化されていると `capture` が最大化後の矩形を返すため、既定の大きさにする。
fn drop_placement<R: tauri::Runtime>(
    source: Option<&tauri::WebviewWindow<R>>,
    at: Position,
) -> store::WindowState {
    let size = source
        .and_then(crate::window::capture)
        .filter(|s| !s.maximized)
        .map(|s| (s.width, s.height))
        .unwrap_or((crate::window::DEFAULT_WIDTH, crate::window::DEFAULT_HEIGHT));

    store::WindowState {
        x: at.x,
        y: at.y,
        width: size.0,
        height: size.1,
        maximized: false,
    }
}

#[tauri::command]
pub fn stash_transfer(state: State<'_, AppState>, payload: String) -> u64 {
    state.stash_transfer(payload)
}

#[tauri::command]
pub fn take_transfer(state: State<'_, AppState>, id: u64) -> Option<String> {
    state.take_transfer(id)
}

#[tauri::command]
pub fn move_tab_to_window(
    app: tauri::AppHandle,
    target: String,
    paths: Vec<String>,
    transfer: Option<u64>,
) -> CoreResult<()> {
    let arrival = crate::TabArrival { paths, transfer };
    if crate::send_tab(&app, &target, &arrival) {
        Ok(())
    } else {
        Err(CoreError::NotFound(target))
    }
}

#[tauri::command]
pub fn tab_drag_begin(
    window: Window,
    app: tauri::AppHandle,
    drag: State<'_, TabDrag>,
    label: String,
    colors: GhostColors,
) {
    drag.begin(&app, window.label());

    #[cfg(windows)]
    let _ = app.run_on_main_thread(move || crate::drag_ghost::show(&label, colors));
    #[cfg(not(windows))]
    let _ = (label, colors);
}

#[tauri::command]
pub fn tab_drag_move(app: tauri::AppHandle, drag: State<'_, TabDrag>) {
    #[cfg(windows)]
    let _ = app.run_on_main_thread(crate::drag_ghost::follow);
    drag.hover(&app);
}

#[tauri::command]
pub fn tab_drag_end(
    window: Window,
    app: tauri::AppHandle,
    drag: State<'_, TabDrag>,
) -> Option<String> {
    #[cfg(windows)]
    let _ = app.run_on_main_thread(crate::drag_ghost::hide);
    drag.end(&app, window.label())
}

/// NOTE: `decorations: false` では Windows がボタンの位置を把握できず、Snap Layouts が表示されない。
#[tauri::command]
pub fn set_snap_layouts_target(
    window: Window,
    app: tauri::AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) {
    #[cfg(windows)]
    crate::snap_layouts::set_target(&app, window.label(), x, y, width, height);

    #[cfg(not(windows))]
    let _ = (window, app, x, y, width, height);
}

#[tauri::command]
pub fn store_set_session(
    window: Window,
    state: State<'_, AppState>,
    paths: Vec<String>,
    active: usize,
) {
    // サテライトも書くと、復元される内容が操作の順序で変わる（ADR-0016）。
    if window.label() != crate::window::MAIN_LABEL {
        return;
    }
    state.update_store(|s| {
        s.session = store::Session { paths, active };
        s.session = std::mem::take(&mut s.session).sanitized();
    });
}

#[tauri::command]
pub fn store_push_recent(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> CoreResult<Vec<RecentEntry>> {
    let resolved = document::canonicalize(Path::new(&path))?;
    let now = store::now_ms();
    let recent = state.update_store(|s| {
        s.push_recent(resolved.display().to_string(), now);
        s.recent.clone()
    });
    crate::tray::refresh(&app);
    Ok(recent)
}

#[tauri::command]
pub fn store_remove_recent(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Vec<RecentEntry> {
    let recent = state.update_store(|s| {
        s.remove_recent(&path);
        s.recent.clone()
    });
    crate::tray::refresh(&app);
    recent
}

#[tauri::command]
pub fn store_set_zoom(state: State<'_, AppState>, zoom: f64) {
    let clamped = if zoom.is_finite() {
        zoom.clamp(store::ZOOM_MIN, store::ZOOM_MAX)
    } else {
        store::ZOOM_DEFAULT
    };
    state.update_store(|s| s.zoom = clamped);
}

#[tauri::command]
pub fn store_set_panes(state: State<'_, AppState>, panes: store::Panes) {
    let sane = panes.sanitized();
    state.update_store(|s| s.panes = sane);
}

#[tauri::command]
pub fn store_set_split(state: State<'_, AppState>, split: f64) {
    let sane = if split.is_finite() {
        split.clamp(store::SPLIT_MIN, store::SPLIT_MAX)
    } else {
        store::SPLIT_DEFAULT
    };
    state.update_store(|s| s.split = sane);
}

#[tauri::command]
pub fn read_settings(state: State<'_, AppState>) -> settings::SettingsLoad {
    let loaded = state.reload_settings();
    crate::autostart::sync(&loaded.values, state.has_residency());
    loaded
}

#[tauri::command]
pub fn write_settings(
    state: State<'_, AppState>,
    watcher: State<'_, FileWatcher>,
    patch: serde_json::Map<String, serde_json::Value>,
) -> CoreResult<settings::Settings> {
    let next = state.patch_settings(patch)?;
    crate::autostart::sync(&next, state.has_residency());
    // 記録しないと、自分の保存を外部変更として検出する。
    if let Some(path) = state.settings_path() {
        watcher.note_self_write(path);
    }
    Ok(next)
}

#[tauri::command]
pub fn open_settings_file(app: tauri::AppHandle, state: State<'_, AppState>) -> CoreResult<()> {
    let path = state
        .settings_path()
        .ok_or_else(|| CoreError::Io("設定の保存先が決まらない".into()))?;
    tauri_plugin_opener::OpenerExt::opener(&app)
        .open_path(path.display().to_string(), None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn list_user_themes(state: State<'_, AppState>) -> Vec<themes::UserTheme> {
    themes::load_all(state.themes_dir())
}

/// 設定の保存より前に再描画が始まるため、パスは引数で受け取る（ADR-0023 §3.4）。
#[tauri::command]
pub fn read_marp_themes(paths: Vec<String>) -> marp_themes::MarpThemes {
    marp_themes::load(&paths)
}

#[tauri::command]
pub fn open_themes_dir(app: tauri::AppHandle, state: State<'_, AppState>) -> CoreResult<()> {
    let dir = state
        .themes_dir()
        .ok_or_else(|| CoreError::Io("配色の置き場所が決まらない".into()))?;

    themes::ensure_dir(dir)?;

    tauri_plugin_opener::OpenerExt::opener(&app)
        .open_path(dir.display().to_string(), None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn watch_path(window: Window, watcher: State<'_, FileWatcher>, path: String) {
    watcher.watch_document(window.label(), Path::new(&path));
}

#[tauri::command]
pub fn unwatch_path(window: Window, watcher: State<'_, FileWatcher>, path: String) {
    watcher.release(window.label(), Path::new(&path));
}

#[tauri::command]
pub fn report_trace(state: State<'_, AppState>, marks: Vec<Mark>) {
    state.trace.extend(marks);
}

#[tauri::command]
pub fn ready(window: Window, state: State<'_, AppState>) {
    let main = window.label() == crate::window::MAIN_LABEL;
    if main {
        state.trace.mark("T9", None);
    }

    let background = main && state.args.background;
    if background {
        if !window.is_visible().unwrap_or(true) {
            if let Some(webview) = window.app_handle().get_webview_window(window.label()) {
                crate::webview::suspend(&webview);
            }
        }
    } else {
        let _ = window.show();
        let _ = window.set_focus();
    }

    // NOTE: `hwnd()` はイベントループへの問い合わせであり、`setup()` の中では結果が返らないため、ここで実行する。
    #[cfg(windows)]
    crate::snap_layouts::install(window.app_handle(), window.label());

    if !main {
        return;
    }

    state.trace.flush("cold");
    if state.trace.exit_after() {
        let app = window.app_handle().clone();
        // NOTE: 即座に終了すると WebView 側の後処理が実行されない。
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(50));
            app.exit(0);
        });
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    state.set_residency(crate::tray::detect());

    // トレイを作れない環境では戻す手段が無いため、`✕` を終了の意味に戻す。
    if let Err(e) = crate::tray::install(window.app_handle()) {
        eprintln!("[marxdown] トレイアイコンを作れなかった: {e}");
        state.set_residency(cfg!(target_os = "macos"));
    }

    crate::autostart::sync(&state.settings_snapshot().values, state.has_residency());

    crate::update::on_startup(window.app_handle());
}

/// 購読より前に届いた「開く」要求は、イベントで送ると失われるため返り値で渡す。
/// NOTE: 呼んだ後に届いた要求はイベントで送るため、フロントは購読が済んでから呼ぶ。
#[tauri::command]
pub fn take_deferred_opens(
    window: Window,
    state: State<'_, AppState>,
) -> Option<crate::OpenRequest> {
    if window.label() != crate::window::MAIN_LABEL {
        return None;
    }
    let paths = state.finish_deferred_opens();
    (!paths.is_empty()).then(|| crate::open_request(&state, paths))
}

/// `take_deferred_opens` と同じ理由で、購読より前に届いた標準入力を返り値で渡す。
#[tauri::command]
pub fn take_deferred_tabs(window: Window, state: State<'_, AppState>) -> Vec<crate::TabArrival> {
    if window.label() != crate::window::MAIN_LABEL {
        return Vec::new();
    }
    state
        .finish_deferred_transfers()
        .into_iter()
        .map(crate::TabArrival::of_transfer)
        .collect()
}

#[tauri::command]
pub fn open_external(app: tauri::AppHandle, url: String) -> CoreResult<()> {
    let allowed =
        url.starts_with("https://") || url.starts_with("http://") || url.starts_with("mailto:");
    if !allowed {
        return Err(CoreError::InvalidArgument(format!(
            "許可されないスキーム: {url}"
        )));
    }
    tauri_plugin_opener::OpenerExt::opener(&app)
        .open_url(url, None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

/// 信頼できない文書のリンクから任意のファイルを開かせないため、許可ディレクトリの配下に限定する（ADR-0006）。
#[tauri::command]
pub fn open_local_file(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> CoreResult<()> {
    let resolved = scope::resolve_within(&state.asset_roots(), Path::new(&path))?;
    tauri_plugin_opener::OpenerExt::opener(&app)
        .open_path(resolved.display().to_string(), None::<&str>)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn reveal_in_file_manager(app: tauri::AppHandle, path: String) -> CoreResult<()> {
    let resolved = document::canonicalize(Path::new(&path))?;
    tauri_plugin_opener::OpenerExt::opener(&app)
        .reveal_item_in_dir(&resolved)
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn startup_trace(state: State<'_, AppState>) -> crate::trace::TraceReport {
    state.trace.report("cold")
}

#[tauri::command]
pub fn app_quit(app: tauri::AppHandle) {
    crate::close::request_quit(&app);
}

#[tauri::command]
pub async fn check_update(app: tauri::AppHandle) -> CoreResult<Option<crate::update::UpdateInfo>> {
    crate::update::check(&app)
        .await
        .map_err(|e| CoreError::Io(e.to_string()))
}

#[tauri::command]
pub fn app_info(app: tauri::AppHandle) -> crate::about::AppInfo {
    crate::about::app_info(&app)
}

#[tauri::command]
pub fn open_bundled_file(app: tauri::AppHandle, file: crate::about::BundledFile) -> CoreResult<()> {
    crate::about::open_bundled(&app, file)
}

#[tauri::command]
pub async fn install_update(app: tauri::AppHandle) -> CoreResult<crate::update::InstallRefusal> {
    crate::update::install(&app).await.map_err(CoreError::Io)
}

#[tauri::command]
pub fn set_dirty(window: Window, state: State<'_, AppState>, dirty: bool) {
    state.set_dirty(window.label(), dirty);
}

#[tauri::command]
pub async fn confirm_discard(window: Window) -> DiscardChoice {
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    // NOTE: `YesNoCancelCustom` の結果は常に `Custom(ラベル文字列)` で返るため、ラベルで判定する（tauri-plugin-dialog の仕様）。
    let text = crate::i18n::text();

    let (tx, mut rx) = tauri::async_runtime::channel(1);

    window
        .dialog()
        .message(text.dirty_message)
        .title("Marxdown")
        .kind(MessageDialogKind::Warning)
        .parent(&window)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            text.save.to_string(),
            text.discard.to_string(),
            text.cancel.to_string(),
        ))
        .show_with_result(move |result| {
            let choice = match result {
                MessageDialogResult::Custom(label) if label == text.save => DiscardChoice::Save,
                MessageDialogResult::Custom(label) if label == text.discard => {
                    DiscardChoice::Discard
                }
                _ => DiscardChoice::Cancel,
            };
            let _ = tx.try_send(choice);
        });

    rx.recv().await.unwrap_or(DiscardChoice::Cancel)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum DiscardChoice {
    Save,
    Discard,
    Cancel,
}

#[tauri::command]
pub fn warm_done(
    state: State<'_, AppState>,
    request_id: u64,
    path: String,
    detail: String,
    kind: Option<String>,
) -> Option<f64> {
    let elapsed = state.end_warm(request_id)?;

    if let Some(log) = state.trace.warm_log_path() {
        let record = serde_json::json!({
            "kind": kind.as_deref().unwrap_or("warm"),
            "requestId": request_id,
            "elapsedMs": elapsed,
            "path": path,
            "detail": detail,
        });
        if let Ok(line) = serde_json::to_string(&record) {
            use std::io::Write;
            let appended = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(&log)
                .and_then(|mut f| writeln!(f, "{line}"));
            if let Err(e) = appended {
                eprintln!("[marxdown] ウォーム起動ログの追記に失敗: {e}");
            }
        }
    }

    Some(elapsed)
}

/// 任意のパスへ書き込める経路を作らないため、書き出し先はフロントから受け取らない。
#[tauri::command]
pub fn bench_input_done(window: Window, state: State<'_, AppState>, json: String) {
    let Some(out) = state.args.bench_input.as_ref() else {
        return;
    };

    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Err(e) = std::fs::write(out, json) {
        eprintln!("[marxdown] 入力レスポンス計測の書き出しに失敗: {e}");
    }

    let app = window.app_handle().clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(50));
        app.exit(0);
    });
}

pub const EVENT_ENTRIES_MOVED: &str = "marxdown://entries-moved";
pub const EVENT_ENTRIES_REMOVED: &str = "marxdown://entries-removed";

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EntriesMoved {
    moves: Vec<fsops::Moved>,
    recent: Vec<RecentEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct EntriesRemoved {
    paths: Vec<String>,
    recent: Vec<RecentEntry>,
}

fn reject_nul<'a>(paths: impl IntoIterator<Item = &'a String>) -> CoreResult<()> {
    if paths.into_iter().any(|p| p.contains('\0')) {
        return Err(CoreError::InvalidArgument("パスに NUL が含まれる".into()));
    }
    Ok(())
}

fn announce_moves(app: &tauri::AppHandle, moves: Vec<fsops::Moved>) {
    if moves.is_empty() {
        return;
    }
    let recent = app.state::<AppState>().relocate_recent(&moves);
    crate::tray::refresh(app);
    let _ = app.emit(EVENT_ENTRIES_MOVED, EntriesMoved { moves, recent });
}

fn announce_removed(app: &tauri::AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let recent = app.state::<AppState>().forget_recent(&paths);
    crate::tray::refresh(app);
    let _ = app.emit(EVENT_ENTRIES_REMOVED, EntriesRemoved { paths, recent });
}

/// NOTE: 同期コマンドはメインスレッドで実行されるため、時間のかかる処理は別スレッドに移す。
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> CoreResult<T> + Send + 'static,
) -> CoreResult<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| CoreError::Io(e.to_string()))?
}

#[tauri::command]
pub fn create_entry(
    state: State<'_, AppState>,
    parent: String,
    name: String,
    dir: bool,
) -> CoreResult<String> {
    reject_nul([&parent, &name])?;
    let created = fsops::create(&state.asset_roots(), Path::new(&parent), &name, dir)?;
    Ok(created.display().to_string())
}

#[tauri::command]
pub fn rename_entry(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
    new_name: String,
) -> CoreResult<fsops::Moved> {
    reject_nul([&path, &new_name])?;
    let moved = fsops::rename(&state.asset_roots(), Path::new(&path), &new_name)?;
    if moved.from != moved.to {
        announce_moves(&app, vec![moved.clone()]);
    }
    Ok(moved)
}

#[tauri::command]
pub async fn move_entries(
    app: tauri::AppHandle,
    paths: Vec<String>,
    dest: String,
) -> CoreResult<Vec<fsops::Moved>> {
    reject_nul(paths.iter().chain([&dest]))?;
    blocking(move || {
        let roots = app.state::<AppState>().asset_roots();
        let sources = paths.iter().map(PathBuf::from).collect::<Vec<_>>();
        let mut done = Vec::new();
        let result = fsops::move_into(&roots, &sources, Path::new(&dest), &mut done);
        announce_moves(&app, done.clone());
        result.map(|()| done)
    })
    .await
}

#[tauri::command]
pub async fn copy_entries(
    app: tauri::AppHandle,
    paths: Vec<String>,
    dest: String,
) -> CoreResult<Vec<String>> {
    reject_nul(paths.iter().chain([&dest]))?;
    blocking(move || {
        let roots = app.state::<AppState>().asset_roots();
        let sources = paths
            .iter()
            .map(|p| fsops::resolve_entry(&roots, Path::new(p)))
            .collect::<CoreResult<Vec<_>>>()?;
        let mut done = Vec::new();
        fsops::copy_into(&roots, &sources, Path::new(&dest), &mut done).map(|()| done)
    })
    .await
}

#[tauri::command]
pub async fn trash_entries(window: Window, paths: Vec<String>) -> CoreResult<Vec<String>> {
    reject_nul(&paths)?;
    // `HWND` はスレッドを跨いで渡せないため、数値で渡す。
    #[cfg(windows)]
    let owner = window.hwnd().ok().map(|hwnd| hwnd.0 as isize);
    #[cfg(not(windows))]
    let owner = None;

    let app = window.app_handle().clone();
    blocking(move || {
        let roots = app.state::<AppState>().asset_roots();
        let targets = paths.iter().map(PathBuf::from).collect::<Vec<_>>();
        let mut done = Vec::new();
        let result = fsops::trash(&roots, &targets, owner, &mut done);
        announce_removed(&app, done.clone());
        result.map(|()| done)
    })
    .await
}

/// ドロップされたパスは Rust 側の記録を正とし、`paths` は部分集合の検証にだけ使う。
#[tauri::command]
pub async fn import_dropped(
    window: Window,
    paths: Vec<String>,
    dest: String,
) -> CoreResult<Vec<String>> {
    reject_nul(paths.iter().chain([&dest]))?;
    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    blocking(move || {
        let state = app.state::<AppState>();
        let sources = state.dropped(&label, &paths)?;
        let mut done = Vec::new();
        fsops::copy_into(&state.asset_roots(), &sources, Path::new(&dest), &mut done).map(|()| done)
    })
    .await
}

#[tauri::command]
pub fn open_dropped_folder(
    app: tauri::AppHandle,
    window: Window,
    state: State<'_, AppState>,
    path: String,
) -> CoreResult<String> {
    reject_nul([&path])?;
    let dropped = state
        .dropped(window.label(), std::slice::from_ref(&path))?
        .into_iter()
        .next()
        .ok_or_else(|| CoreError::OutOfScope(path.clone()))?;
    let resolved = dunce::canonicalize(&dropped)
        .map_err(|_| CoreError::NotFound(dropped.display().to_string()))?;
    if !resolved.is_dir() {
        return Err(CoreError::InvalidArgument(resolved.display().to_string()));
    }

    state.allow_asset_root(resolved.clone());
    let _ = app.asset_protocol_scope().allow_directory(&resolved, true);
    Ok(resolved.display().to_string())
}

#[tauri::command]
pub fn watch_tree(
    window: Window,
    state: State<'_, AppState>,
    watcher: State<'_, FileWatcher>,
    dirs: Vec<String>,
) {
    let roots = state.asset_roots();
    let dirs = dirs
        .iter()
        .filter(|d| !d.contains('\0'))
        .filter_map(|d| scope::resolve_within(&roots, Path::new(d)).ok())
        .collect::<Vec<_>>();
    watcher.watch_tree(window.label(), &dirs);
}

#[tauri::command]
pub async fn confirm_action(window: Window, message: String, confirm: String) -> bool {
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    let (tx, mut rx) = tauri::async_runtime::channel(1);
    let expected = confirm.clone();

    window
        .dialog()
        .message(message)
        .title("Marxdown")
        .kind(MessageDialogKind::Warning)
        .parent(&window)
        .buttons(MessageDialogButtons::OkCancelCustom(
            confirm,
            crate::i18n::text().cancel.to_string(),
        ))
        .show_with_result(move |result| {
            let accepted =
                matches!(result, MessageDialogResult::Custom(label) if label == expected);
            let _ = tx.try_send(accepted);
        });

    rx.recv().await.unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discard_choice_serializes_in_camel_case() {
        assert_eq!(
            serde_json::to_string(&DiscardChoice::Save).unwrap(),
            "\"save\""
        );
        assert_eq!(
            serde_json::to_string(&DiscardChoice::Discard).unwrap(),
            "\"discard\""
        );
        assert_eq!(
            serde_json::to_string(&DiscardChoice::Cancel).unwrap(),
            "\"cancel\""
        );
    }
}
