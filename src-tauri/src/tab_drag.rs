//! ポインタを捕捉している間、下にある他のウィンドウはイベントを受け取らないため、判定と強調の指示を Rust 側で行う（ADR-0017）。

use std::sync::Mutex;

use serde::Deserialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

pub const EVENT_TAB_DRAG_OVER: &str = "marxdown://tab-drag-over";

#[derive(Debug, Default, Clone, Copy, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct GhostColors {
    pub background: [u8; 3],
    pub foreground: [u8; 3],
    pub border: [u8; 3],
}

#[derive(Default)]
pub struct TabDrag(Mutex<Option<Session>>);

struct Session {
    source: String,
    over: Option<String>,
}

impl TabDrag {
    pub fn begin<R: Runtime>(&self, app: &AppHandle<R>, source: &str) {
        let stale = self.0.lock().ok().and_then(|mut guard| {
            guard.replace(Session {
                source: source.to_owned(),
                over: None,
            })
        });
        if let Some(label) = stale.and_then(|session| session.over) {
            notify(app, &label, false);
        }
    }

    pub fn hover<R: Runtime>(&self, app: &AppHandle<R>) {
        let Some(source) = self.source() else {
            return;
        };
        let now = window_under_cursor(app, &source);

        let previous = {
            let Ok(mut guard) = self.0.lock() else {
                return;
            };
            let Some(session) = guard.as_mut() else {
                return;
            };
            if session.over == now {
                return;
            }
            std::mem::replace(&mut session.over, now.clone())
        };

        if let Some(label) = previous {
            notify(app, &label, false);
        }
        if let Some(label) = now {
            notify(app, &label, true);
        }
    }

    /// NOTE: ポインタをすぐ離すと、開始より先に終了が届くことがある。
    pub fn end<R: Runtime>(&self, app: &AppHandle<R>, caller: &str) -> Option<String> {
        let session = self.0.lock().ok().and_then(|mut guard| guard.take());
        let source = match session {
            Some(session) => {
                if let Some(label) = &session.over {
                    notify(app, label, false);
                }
                session.source
            }
            None => caller.to_owned(),
        };
        window_under_cursor(app, &source)
    }

    pub fn forget(&self, label: &str) -> bool {
        let Ok(mut guard) = self.0.lock() else {
            return false;
        };
        let Some(session) = guard.as_mut() else {
            return false;
        };
        if session.source == label {
            *guard = None;
            return true;
        }
        if session.over.as_deref() == Some(label) {
            session.over = None;
        }
        false
    }

    fn source(&self) -> Option<String> {
        let guard = self.0.lock().ok()?;
        guard.as_ref().map(|session| session.source.clone())
    }
}

fn notify<R: Runtime>(app: &AppHandle<R>, label: &str, over: bool) {
    let _ = app.emit_to(label, EVENT_TAB_DRAG_OVER, over);
}

#[cfg(windows)]
fn window_under_cursor<R: Runtime>(app: &AppHandle<R>, except: &str) -> Option<String> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetAncestor, GetCursorPos, WindowFromPoint, GA_ROOT,
    };

    let mut point = POINT::default();
    unsafe { GetCursorPos(&mut point) }.ok()?;

    // 返るのはカーソル直下の最も深いウィンドウ（WebView2 の子ウィンドウ）である。
    // トップレベルまで辿ってから、各ウィンドウの `HWND` と比べる。
    let hit = unsafe { WindowFromPoint(point) };
    if hit.is_invalid() {
        return None;
    }
    let root = unsafe { GetAncestor(hit, GA_ROOT) };

    app.webview_windows()
        .into_iter()
        .filter(|(label, _)| label != except)
        .find(|(_, window)| window.hwnd().is_ok_and(|hwnd| hwnd == root))
        .map(|(label, _)| label)
}

/// NOTE: Windows 以外では重なり順を調べず、矩形に入る最初のウィンドウを返す。
/// 元のウィンドウの上では、背後に隠れたウィンドウへ移さないよう、常に対象なしとする。
#[cfg(not(windows))]
fn window_under_cursor<R: Runtime>(app: &AppHandle<R>, except: &str) -> Option<String> {
    let cursor = app.cursor_position().ok()?;
    let windows = app.webview_windows();

    if windows
        .get(except)
        .is_some_and(|source| contains(source, cursor))
    {
        return None;
    }

    windows
        .into_iter()
        .filter(|(label, window)| {
            label != except
                && window.is_visible().unwrap_or(false)
                && !window.is_minimized().unwrap_or(true)
        })
        .find(|(_, window)| contains(window, cursor))
        .map(|(label, _)| label)
}

#[cfg(not(windows))]
fn contains<R: Runtime>(
    window: &tauri::WebviewWindow<R>,
    cursor: tauri::PhysicalPosition<f64>,
) -> bool {
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return false;
    };
    let left = f64::from(position.x);
    let top = f64::from(position.y);
    cursor.x >= left
        && cursor.y >= top
        && cursor.x < left + f64::from(size.width)
        && cursor.y < top + f64::from(size.height)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dragging(source: &str, over: Option<&str>) -> TabDrag {
        TabDrag(Mutex::new(Some(Session {
            source: source.to_owned(),
            over: over.map(str::to_owned),
        })))
    }

    fn over(drag: &TabDrag) -> Option<String> {
        drag.0
            .lock()
            .unwrap()
            .as_ref()
            .and_then(|session| session.over.clone())
    }

    #[test]
    fn closing_the_source_window_ends_the_drag() {
        let drag = dragging("main-2", Some("main"));

        assert!(drag.forget("main-2"));
        assert!(drag.source().is_none());
    }

    #[test]
    fn closing_the_window_below_only_forgets_the_highlight() {
        let drag = dragging("main-2", Some("main"));

        assert!(!drag.forget("main"));
        assert_eq!(drag.source().as_deref(), Some("main-2"));
        assert!(over(&drag).is_none());
    }

    #[test]
    fn closing_an_unrelated_window_changes_nothing() {
        let drag = dragging("main-2", Some("main"));

        assert!(!drag.forget("main-3"));
        assert_eq!(over(&drag).as_deref(), Some("main"));
    }
}
