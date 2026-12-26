use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, Window};
use tauri_plugin_dialog::DialogExt;

use crate::dialog;
use crate::dir::{self, Exclude};
use crate::error::{CoreError, CoreResult};
use crate::fsops;
use crate::scope::{reject_nul, AssetScope};
use crate::settings::SettingsService;
use crate::store::{RecentEntry, Store};
use crate::watch::FileWatcher;
use crate::windows::Windows;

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

/// NOTE: `list_dir` のスコープ検証と表記を揃えるため、正規化したパスを返す。
#[tauri::command]
pub async fn pick_folder(
    window: Window,
    assets: State<'_, AssetScope>,
) -> CoreResult<Option<String>> {
    let picked = dialog::pick(|tx| {
        window
            .dialog()
            .file()
            .set_parent(&window)
            .pick_folder(move |picked| {
                let _ = tx.try_send(picked);
            });
    })
    .await?;

    let Some(path) = picked else {
        return Ok(None);
    };
    open_folder(window.app_handle(), &assets, &path).map(Some)
}

#[tauri::command]
pub fn open_dropped_folder(
    window: Window,
    assets: State<'_, AssetScope>,
    windows: State<'_, Windows>,
    path: String,
) -> CoreResult<String> {
    reject_nul([&path])?;
    windows.dropped(window.label(), std::slice::from_ref(&path))?;
    open_folder(window.app_handle(), &assets, Path::new(&path))
}

fn open_folder(app: &AppHandle, assets: &AssetScope, path: &Path) -> CoreResult<String> {
    let resolved =
        dunce::canonicalize(path).map_err(|_| CoreError::NotFound(path.display().to_string()))?;
    if !resolved.is_dir() {
        return Err(CoreError::InvalidArgument(resolved.display().to_string()));
    }
    assets.allow(app, &resolved);
    Ok(resolved.display().to_string())
}

/// 基点を正規化できない場合は、名前だけで判定する。
fn exclude_of(settings: &SettingsService, root: &str) -> Exclude {
    let base = dunce::canonicalize(root).ok();
    Exclude::new(&settings.values().explorer_exclude, base.as_deref())
}

#[tauri::command]
pub fn list_dir(
    assets: State<'_, AssetScope>,
    settings: State<'_, SettingsService>,
    path: String,
    root: String,
) -> CoreResult<Vec<dir::DirEntry>> {
    reject_nul([&path])?;
    dir::list(
        &assets.roots(),
        Path::new(&path),
        &exclude_of(&settings, &root),
    )
}

#[tauri::command]
pub fn list_files(
    assets: State<'_, AssetScope>,
    settings: State<'_, SettingsService>,
    path: String,
    extensions: Vec<String>,
) -> CoreResult<dir::FileList> {
    reject_nul([&path])?;
    dir::list_files(
        &assets.roots(),
        Path::new(&path),
        &extensions,
        &exclude_of(&settings, &path),
    )
}

#[tauri::command]
pub fn list_tree(
    assets: State<'_, AssetScope>,
    settings: State<'_, SettingsService>,
    path: String,
    root: String,
) -> CoreResult<dir::DirTree> {
    reject_nul([&path])?;
    dir::tree(
        &assets.roots(),
        Path::new(&path),
        &exclude_of(&settings, &root),
    )
}

#[tauri::command]
pub fn watch_tree(
    window: Window,
    assets: State<'_, AssetScope>,
    watcher: State<'_, FileWatcher>,
    dirs: Vec<String>,
) {
    let dirs = dirs
        .iter()
        .filter(|d| reject_nul([d]).is_ok())
        .filter_map(|d| assets.resolve(Path::new(d)).ok())
        .collect::<Vec<_>>();
    watcher.watch_tree(window.label(), &dirs);
}

fn announce_moves(app: &AppHandle, moves: Vec<fsops::Moved>) {
    if moves.is_empty() {
        return;
    }
    let recent = app.state::<Store>().update(|s| {
        s.relocate_recent(&moves);
        s.recent.clone()
    });
    crate::tray::refresh(app);
    let _ = app.emit(EVENT_ENTRIES_MOVED, EntriesMoved { moves, recent });
}

fn announce_removed(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let recent = app.state::<Store>().update(|s| {
        s.forget_recent(&paths);
        s.recent.clone()
    });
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
    assets: State<'_, AssetScope>,
    parent: String,
    name: String,
    dir: bool,
) -> CoreResult<String> {
    reject_nul([&parent, &name])?;
    let created = fsops::create(&assets.roots(), Path::new(&parent), &name, dir)?;
    Ok(created.display().to_string())
}

#[tauri::command]
pub fn rename_entry(
    app: AppHandle,
    assets: State<'_, AssetScope>,
    path: String,
    new_name: String,
) -> CoreResult<fsops::Moved> {
    reject_nul([&path, &new_name])?;
    let moved = fsops::rename(&assets.roots(), Path::new(&path), &new_name)?;
    if moved.from != moved.to {
        announce_moves(&app, vec![moved.clone()]);
    }
    Ok(moved)
}

#[tauri::command]
pub async fn move_entries(
    app: AppHandle,
    paths: Vec<String>,
    dest: String,
) -> CoreResult<Vec<fsops::Moved>> {
    reject_nul(paths.iter().chain([&dest]))?;
    blocking(move || {
        let roots = app.state::<AssetScope>().roots();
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
    app: AppHandle,
    paths: Vec<String>,
    dest: String,
) -> CoreResult<Vec<String>> {
    reject_nul(paths.iter().chain([&dest]))?;
    blocking(move || {
        let roots = app.state::<AssetScope>().roots();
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
        let roots = app.state::<AssetScope>().roots();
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
        let sources = app.state::<Windows>().dropped(&label, &paths)?;
        let roots = app.state::<AssetScope>().roots();
        let mut done = Vec::new();
        fsops::copy_into(&roots, &sources, Path::new(&dest), &mut done).map(|()| done)
    })
    .await
}
