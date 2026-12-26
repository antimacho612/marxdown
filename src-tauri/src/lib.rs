mod about;
pub mod asset;
mod autostart;
#[cfg(test)]
mod bindings;
mod bootstrap;
pub mod cli;
pub mod close;
pub mod commands;
mod detach;
pub mod dir;
mod document;
pub mod drag_ghost;
pub mod error;
mod export;
pub mod fsops;
pub mod glob;
pub mod i18n;
#[cfg(target_os = "macos")]
mod macos;
pub mod marp_themes;
pub mod path_env;
pub mod scope;
pub mod settings;
pub mod snap_layouts;
pub mod state;
mod stdin;
pub mod store;
pub mod tab_drag;
pub mod themes;
pub mod trace;
pub mod tray;
pub mod update;
pub mod watch;
pub mod webview;
pub mod window;

use std::path::Path;
use std::time::Instant;

use tauri::{Emitter, Manager};

#[derive(Debug, Clone, serde::Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct OpenRequest {
    pub request_id: u64,
    pub paths: Vec<String>,
    pub mode: Option<cli::ViewMode>,
    pub trace: bool,
}

pub const EVENT_OPEN_REQUEST: &str = "marxdown://open-request";

pub fn forward_open<R: tauri::Runtime>(app: &tauri::AppHandle<R>, paths: Vec<String>) {
    let Some(state) = app.try_state::<state::AppState>() else {
        return;
    };
    let request = open_request(&state, paths);
    let _ = app.emit_to(target_window(app).as_str(), EVENT_OPEN_REQUEST, &request);
}

pub(crate) fn open_request(state: &state::AppState, paths: Vec<String>) -> OpenRequest {
    OpenRequest {
        request_id: state.begin_warm(),
        paths,
        mode: None,
        trace: false,
    }
}

/// NOTE: 存在しないラベルを返すと、トレイに格納したウィンドウを戻せなくなる。
pub fn target_window<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> String {
    let focused = app
        .try_state::<state::AppState>()
        .map(|s| s.focused_label())
        .unwrap_or_else(|| window::MAIN_LABEL.to_owned());

    if app.get_webview_window(&focused).is_some() {
        return focused;
    }
    if app.get_webview_window(window::MAIN_LABEL).is_some() {
        return window::MAIN_LABEL.to_owned();
    }

    let mut labels = app.webview_windows().into_keys().collect::<Vec<_>>();
    labels.sort_unstable();
    labels
        .into_iter()
        .next()
        .unwrap_or_else(|| window::MAIN_LABEL.to_owned())
}

pub fn open_satellite(
    app: &tauri::AppHandle,
    state: &state::AppState,
    paths: Vec<String>,
    mode: Option<cli::ViewMode>,
    transfer: Option<u64>,
    placement: Option<store::WindowState>,
) -> tauri::Result<String> {
    let args = cli::CliArgs {
        paths: paths.iter().map(std::path::PathBuf::from).collect(),
        mode,
        ..cli::CliArgs::default()
    };

    let store = store::StoreData {
        session: store::Session::default(),
        ..state.store_snapshot()
    };
    let settings = state.settings_snapshot();
    let preview_theme = themes::find(state.themes_dir(), &settings.values.preview_theme);

    let trace = trace::Trace::start(Instant::now());
    let mut payload = bootstrap::build(&args, &trace, &store, &settings, preview_theme);
    payload.role = bootstrap::WindowRole::Satellite;
    payload.transfer = transfer;

    let label = state.next_window_label();
    window::create(app, &label, &payload, placement)?;

    // NOTE: 初期ドキュメントは `read_document` を経由しないため、ここで登録しないと相対パスの画像が 403 になる。
    let roots = payload
        .document
        .as_ref()
        .and_then(|d| {
            std::path::Path::new(&d.meta.path)
                .parent()
                .map(Path::to_path_buf)
        })
        .into_iter()
        .chain(
            payload
                .workspace_root
                .as_ref()
                .map(std::path::PathBuf::from),
        );

    for root in roots {
        state.allow_asset_root(root.clone());
        let _ = app.asset_protocol_scope().allow_directory(&root, true);
    }

    Ok(label)
}

#[derive(Debug, Clone, serde::Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TabArrival {
    pub paths: Vec<String>,
    pub transfer: Option<u64>,
}

impl TabArrival {
    pub(crate) fn of_transfer(id: u64) -> Self {
        Self {
            paths: Vec::new(),
            transfer: Some(id),
        }
    }
}

pub const EVENT_TAB_ARRIVE: &str = "marxdown://tab-arrive";

pub fn send_tab<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    target: &str,
    arrival: &TabArrival,
) -> bool {
    if app.get_webview_window(target).is_none() {
        return false;
    }
    // NOTE: サスペンド中の WebView はイベントを受け取ってもスクリプトが動かないため、先に復帰させる。
    close::bring_forward(app, target);
    app.emit_to(target, EVENT_TAB_ARRIVE, arrival).is_ok()
}

/// NOTE: `Resized` はドラッグ中に毎フレーム発火するため、変化したときだけ送る。
pub const EVENT_WINDOW_MAXIMIZED: &str = "marxdown://window-maximized";

pub const EVENT_TRAY_OPEN: &str = "marxdown://tray-open";

pub const EVENT_TRAY_RESUME: &str = "marxdown://tray-resume";

pub const EVENT_SAVE_AND_QUIT: &str = "marxdown://save-and-quit";

pub const EVENT_SAVE_AND_CLOSE: &str = "marxdown://save-and-close";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // NOTE: T0 の計測点のため、これより前に処理を置かない。
    let t0 = Instant::now();

    let args = cli::parse_process_args();

    if args.show_help {
        println!("{}", i18n::text().help);
        return;
    }
    if args.show_version {
        println!("marxdown {}", env!("CARGO_PKG_VERSION"));
        return;
    }
    if let Some(op) = args.path_op {
        std::process::exit(path_env::run(op));
    }
    if args.stdin {
        let argv: Vec<String> = std::env::args().skip(1).collect();
        std::process::exit(stdin::run(&argv));
    }
    #[cfg(unix)]
    if detach::should_detach(&args) {
        std::process::exit(detach::run());
    }

    // NOTE: WebView2 は環境変数を初期化時に読むため、ウィンドウ生成より前に設定する。
    if args.gc_probe {
        std::env::set_var(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--js-flags=--expose-gc",
        );
        eprintln!("[marxdown] --gc-probe: DevTools のコンソールで gc() を呼べます");
    }

    let mut trace = trace::Trace::start(t0);
    trace.configure(args.trace_startup.clone(), args.exit_after_trace);
    trace.mark("T1", Some(format!("{} path(s)", args.paths.len())));

    // `tauri::Manager::path()` は AppHandle の構築後にしか使えないため、`identifier` から保存先を決める。
    let context = tauri::generate_context!();
    store::migrate_legacy_dir(&context.config().identifier);
    let store_path = store::store_path(&context.config().identifier);
    let store_data = store::load(store_path.as_deref());
    let restore_window = store_data.window;

    // 設定を読むより前に実行する。
    let migrated = themes::migrate_legacy_css(&context.config().identifier);

    let settings_path = settings::settings_path(&context.config().identifier);
    let mut settings_data = settings::load(settings_path.as_deref());
    i18n::init(settings_data.values.ui_language);

    // 戻す手段が無いと、見えないプロセスが残る（ADR-0022）。
    if args.background && !settings_data.values.window_close_to_tray {
        return;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    if args.background && !tray::detect() {
        return;
    }

    if settings_data.broken.is_none() {
        let mut changed = false;
        if migrated.preview && settings_data.values.preview_theme == settings::DEFAULT_THEME_ID {
            settings_data.values.preview_theme = themes::MIGRATED_PREVIEW_ID.to_owned();
            changed = true;
        }
        if migrated.editor && settings_data.values.editor_theme == settings::DEFAULT_THEME_ID {
            settings_data.values.editor_theme = themes::MIGRATED_EDITOR_ID.to_owned();
            changed = true;
        }
        if let (true, Some(path)) = (changed, settings_path.as_deref()) {
            let _ = settings::save(path, &settings_data.values);
        }
    }

    // NOTE: ディレクトリが存在しないと、後から置かれたファイルを監視で検出できない。
    let themes_dir = themes::themes_dir(&context.config().identifier);
    if let Some(dir) = themes_dir.as_deref() {
        let _ = std::fs::create_dir_all(dir);
    }

    let preview_theme = themes::find(themes_dir.as_deref(), &settings_data.values.preview_theme);

    let mut payload = bootstrap::build(&args, &trace, &store_data, &settings_data, preview_theme);
    trace.mark(
        "T2",
        payload
            .document
            .as_ref()
            .map(|d| format!("{} bytes, inlined={}", d.meta.size, d.content.is_some())),
    );

    let stdin_file = args.stdin_file.clone();
    let state = state::AppState::new(
        args,
        trace,
        &payload,
        store_data,
        settings_data,
        state::ConfigPaths {
            store: store_path,
            settings: settings_path,
            themes: themes_dir,
        },
    );

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let forwarded = cli::parse(
                &argv.into_iter().skip(1).collect::<Vec<_>>(),
                std::path::Path::new(&cwd),
            );
            if forwarded.background {
                return;
            }

            let state = app.state::<state::AppState>();
            let paths = forwarded
                .paths
                .iter()
                .map(|p| p.display().to_string())
                .collect::<Vec<_>>();

            let request = state.defer_open(paths).map(|paths| OpenRequest {
                mode: forwarded.mode,
                trace: forwarded.trace_startup.is_some(),
                ..open_request(&state, paths)
            });
            close::restore(app);
            let target = target_window(app);
            if let Some(request) = request {
                let _ = app.emit_to(target.as_str(), EVENT_OPEN_REQUEST, &request);
            }

            // 失敗を表示する画面がまだ無いため、標準エラーへ書く。
            if let Some(file) = forwarded.stdin_file.as_deref() {
                match stdin::take(file) {
                    Ok(transfer) => {
                        let id = state.stash_transfer(transfer);
                        if let Some(id) = state.defer_transfer(id) {
                            send_tab(app, &target, &TabArrival::of_transfer(id));
                        }
                    }
                    Err(e) => eprintln!("[marxdown] 標準入力を開けませんでした: {e}"),
                }
            }
        }));
    }

    #[cfg(target_os = "macos")]
    {
        builder = builder
            .menu(macos::menu)
            .on_menu_event(macos::on_menu_event);
    }

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(state)
        .manage(update::Updates::default())
        .manage(tab_drag::TabDrag::default())
        .invoke_handler(tauri::generate_handler![
            commands::read_document,
            commands::write_document,
            commands::resolve_asset,
            commands::write_asset,
            commands::list_dir,
            commands::list_files,
            commands::list_tree,
            commands::allow_image_dir,
            commands::pick_file,
            commands::pick_folder,
            commands::pick_save_path,
            commands::set_dirty,
            commands::confirm_discard,
            commands::store_push_recent,
            commands::store_set_session,
            commands::store_remove_recent,
            commands::store_set_zoom,
            commands::store_set_panes,
            commands::store_set_split,
            commands::read_settings,
            commands::write_settings,
            commands::open_settings_file,
            commands::list_user_themes,
            commands::open_themes_dir,
            commands::read_marp_themes,
            commands::watch_path,
            commands::unwatch_path,
            commands::window_minimize,
            commands::window_toggle_maximize,
            commands::window_close,
            commands::window_is_maximized,
            commands::set_snap_layouts_target,
            commands::open_satellite,
            commands::stash_transfer,
            commands::take_transfer,
            commands::move_tab_to_window,
            commands::tab_drag_begin,
            commands::tab_drag_move,
            commands::tab_drag_end,
            commands::report_trace,
            commands::ready,
            commands::take_deferred_opens,
            commands::take_deferred_tabs,
            commands::open_external,
            commands::open_local_file,
            commands::reveal_in_file_manager,
            commands::create_entry,
            commands::rename_entry,
            commands::move_entries,
            commands::copy_entries,
            commands::trash_entries,
            commands::import_dropped,
            commands::open_dropped_folder,
            commands::watch_tree,
            commands::confirm_action,
            commands::startup_trace,
            commands::warm_done,
            commands::bench_input_done,
            commands::app_quit,
            commands::check_update,
            commands::install_update,
            commands::app_info,
            commands::open_bundled_file,
            export::export_html,
            export::export_pdf,
            export::print_dialog,
            export::inline_image,
        ])
        .setup(move |app| {
            let state = app.state::<state::AppState>();
            state.trace.mark("T2b", None);

            // NOTE: `setup` より前に読むと、単一インスタンスの 2 つ目が一時ファイルを消し、転送先が読めない。
            if let Some(file) = stdin_file {
                match stdin::take(&file) {
                    Ok(transfer) => payload.transfer = Some(state.stash_transfer(transfer)),
                    Err(e) => {
                        payload.document_error = Some(bootstrap::BootstrapError {
                            path: "-".to_owned(),
                            kind: e.kind(),
                            message: e.to_string(),
                        });
                    }
                }
            }

            // NOTE: Finder から開いたファイルは、argv ではなく `RunEvent::Opened` でこの `setup` より前に届く。
            #[cfg(target_os = "macos")]
            let payload = {
                let opened = state.take_launch_opens();
                if opened.is_empty() {
                    payload
                } else {
                    launch_payload(&state, opened)
                }
            };
            #[cfg(target_os = "macos")]
            macos::guard_termination(app.handle());

            // NOTE: 初期ドキュメントは `read_document` を経由しないため、ここで登録しないと相対パスの画像が 403 になる。
            for root in state.asset_roots() {
                let _ = app.asset_protocol_scope().allow_directory(root, true);
            }

            // WebView が送る `watch_path` より前に登録する。
            app.manage(watch::FileWatcher::start(app.handle().clone()));

            let main = window::create(app.handle(), window::MAIN_LABEL, &payload, restore_window)?;
            state.trace.mark("T3", None);

            // NOTE: フロントは矩形を 1 度しか送らないことがあるため、受け皿を先に用意する。
            #[cfg(windows)]
            snap_layouts::prepare(app.handle(), &main);
            #[cfg(not(windows))]
            let _ = main;

            if let Some(path) = state.settings_path() {
                app.state::<watch::FileWatcher>()
                    .watch(path, watch::Role::Settings);
            }
            if let Some(path) = state.themes_dir() {
                app.state::<watch::FileWatcher>()
                    .watch(path, watch::Role::Themes);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label().to_owned();

            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                window
                    .state::<state::AppState>()
                    .note_drop(&label, paths.clone());
                return;
            }

            // NOTE: `emit` は全ウィンドウへ配るため、`emit_to` を使う。
            if matches!(event, tauri::WindowEvent::Resized(_)) {
                let now = window.is_maximized().unwrap_or(false);
                if window
                    .state::<state::AppState>()
                    .note_maximized(&label, now)
                {
                    let _ = window.emit_to(label.as_str(), EVENT_WINDOW_MAXIMIZED, now);
                }
                return;
            }

            if let tauri::WindowEvent::Focused(true) = event {
                window.state::<state::AppState>().note_focused(&label);
                update::on_focus(window.app_handle());
                return;
            }

            // 常駐するため、破棄しないと閉じたウィンドウのダーティが終了の確認に影響し続け、監視も増え続ける。
            if matches!(event, tauri::WindowEvent::Destroyed) {
                let app = window.app_handle();
                app.state::<state::AppState>().forget_window(&label);
                app.state::<watch::FileWatcher>().release_window(&label);
                #[cfg(windows)]
                snap_layouts::forget(app, &label);
                // 表示を消す指示を送るウィンドウがもう無いため、ここで消す。
                if app.state::<tab_drag::TabDrag>().forget(&label) {
                    #[cfg(windows)]
                    let _ = app.run_on_main_thread(drag_ghost::hide);
                }
                return;
            }

            // NOTE: 格納と `Ctrl+Q` ではこのイベントが発火しないため、位置の保存は `close.rs` でも行う（ADR-0007）。
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if close::on_close_requested(window.app_handle(), &label) {
                    api.prevent_close();
                }
            }
        })
        .build(context)
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            match _event {
                tauri::RunEvent::Opened { urls } => macos::on_opened(_app, urls),
                tauri::RunEvent::Reopen {
                    has_visible_windows,
                    ..
                } => macos::on_reopen(_app, has_visible_windows),
                _ => {}
            }
        });
}

#[cfg(target_os = "macos")]
fn launch_payload(state: &state::AppState, paths: Vec<String>) -> bootstrap::Bootstrap {
    let args = cli::CliArgs {
        paths: paths.iter().map(std::path::PathBuf::from).collect(),
        ..state.args.clone()
    };
    let store = state.store_snapshot();
    let settings = state.settings_snapshot();
    let preview_theme = themes::find(state.themes_dir(), &settings.values.preview_theme);
    let payload = bootstrap::build(&args, &state.trace, &store, &settings, preview_theme);

    let roots = payload
        .document
        .as_ref()
        .and_then(|d| Path::new(&d.meta.path).parent().map(Path::to_path_buf))
        .into_iter()
        .chain(
            payload
                .workspace_root
                .as_ref()
                .map(std::path::PathBuf::from),
        );
    for root in roots {
        state.allow_asset_root(root);
    }
    payload
}
