use serde::Deserialize;
use tauri::{AppHandle, Manager, State, Window};

use crate::cli::ViewMode;
use crate::error::{CoreError, CoreResult};
use crate::launch::LaunchQueue;
use crate::tab_drag::{GhostColors, TabDrag};
use crate::transfer::{self, TabArrival, Transfers};
use crate::window::{cascade_from, MAIN_LABEL};
use crate::windows;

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

/// NOTE: `decorations: false` では Windows がボタンの位置を把握できず、Snap Layouts が表示されない。
#[tauri::command]
pub fn set_snap_layouts_target(
    window: Window,
    app: AppHandle,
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
    app: AppHandle,
    paths: Vec<String>,
    mode: Option<ViewMode>,
    transfer: Option<u64>,
    position: Option<Position>,
) -> CoreResult<String> {
    let source = app.get_webview_window(window.label());
    let placement = match position {
        Some(at) => Some(windows::placement_at(source.as_ref(), at.x, at.y)),
        None => source.as_ref().and_then(cascade_from),
    };

    windows::open_satellite(&app, paths, mode, transfer, placement)
        .map_err(|e| CoreError::Io(format!("ウィンドウを作れなかった: {e}")))
}

#[tauri::command]
pub fn stash_transfer(transfers: State<'_, Transfers>, payload: String) -> u64 {
    transfers.stash(payload)
}

#[tauri::command]
pub fn take_transfer(transfers: State<'_, Transfers>, id: u64) -> Option<String> {
    transfers.take(id)
}

#[tauri::command]
pub fn move_tab_to_window(
    app: AppHandle,
    target: String,
    paths: Vec<String>,
    transfer: Option<u64>,
) -> CoreResult<()> {
    if transfer::send_tab(&app, &target, &TabArrival { paths, transfer }) {
        Ok(())
    } else {
        Err(CoreError::NotFound(target))
    }
}

/// `take_deferred_opens` と同じ理由で、購読より前に届いた標準入力を返り値で渡す。
#[tauri::command]
pub fn take_deferred_tabs(window: Window, queue: State<'_, LaunchQueue>) -> Vec<TabArrival> {
    if window.label() != MAIN_LABEL {
        return Vec::new();
    }
    queue
        .transfers
        .finish()
        .into_iter()
        .map(TabArrival::of_transfer)
        .collect()
}

#[tauri::command]
pub fn tab_drag_begin(
    window: Window,
    app: AppHandle,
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
pub fn tab_drag_move(app: AppHandle, drag: State<'_, TabDrag>) {
    #[cfg(windows)]
    let _ = app.run_on_main_thread(crate::drag_ghost::follow);
    drag.hover(&app);
}

#[tauri::command]
pub fn tab_drag_end(window: Window, app: AppHandle, drag: State<'_, TabDrag>) -> Option<String> {
    #[cfg(windows)]
    let _ = app.run_on_main_thread(crate::drag_ghost::hide);
    drag.end(&app, window.label())
}
