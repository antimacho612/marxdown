use serde_json::{Map, Value};
use tauri::{AppHandle, State};

use super::shell::open_path;
use crate::autostart;
use crate::error::{CoreError, CoreResult};
use crate::marp_themes::{self, MarpThemes};
use crate::settings::{Settings, SettingsLoad, SettingsService};
use crate::store::{Panes, Store};
use crate::themes::{self, ThemesDir, UserTheme};
use crate::tray::Residency;
use crate::watch::FileWatcher;

#[tauri::command]
pub fn read_settings(
    settings: State<'_, SettingsService>,
    residency: State<'_, Residency>,
) -> SettingsLoad {
    let loaded = settings.reload();
    autostart::sync(&loaded.values, residency.available());
    loaded
}

#[tauri::command]
pub fn write_settings(
    settings: State<'_, SettingsService>,
    residency: State<'_, Residency>,
    watcher: State<'_, FileWatcher>,
    patch: Map<String, Value>,
) -> CoreResult<Settings> {
    let next = settings.patch(patch)?;
    autostart::sync(&next, residency.available());
    // 記録しないと、自分の保存を外部変更として検出する。
    watcher.note_self_write(settings.path()?);
    Ok(next)
}

#[tauri::command]
pub fn open_settings_file(app: AppHandle, settings: State<'_, SettingsService>) -> CoreResult<()> {
    open_path(&app, settings.path()?)
}

#[tauri::command]
pub fn list_user_themes(dir: State<'_, ThemesDir>) -> Vec<UserTheme> {
    themes::load_all(dir.0.as_deref())
}

#[tauri::command]
pub fn open_themes_dir(app: AppHandle, dir: State<'_, ThemesDir>) -> CoreResult<()> {
    let dir = dir
        .0
        .as_deref()
        .ok_or_else(|| CoreError::Io("配色の置き場所が決まらない".into()))?;
    themes::ensure_dir(dir)?;
    open_path(&app, dir)
}

/// 設定の保存より前に再描画が始まるため、パスは引数で受け取る（ADR-0023 §3.4）。
#[tauri::command]
pub fn read_marp_themes(paths: Vec<String>) -> MarpThemes {
    marp_themes::load(&paths)
}

#[tauri::command]
pub fn store_set_zoom(store: State<'_, Store>, zoom: f64) {
    store.update(|s| s.set_zoom(zoom));
}

#[tauri::command]
pub fn store_set_panes(store: State<'_, Store>, panes: Panes) {
    store.update(|s| s.panes = panes.sanitized());
}

#[tauri::command]
pub fn store_set_split(store: State<'_, Store>, split: f64) {
    store.update(|s| s.set_split(split));
}
