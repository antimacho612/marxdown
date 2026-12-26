use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use tauri::{
    AppHandle, DragDropEvent, Emitter, Manager, Runtime, WebviewWindow, Window, WindowEvent,
};

use crate::bootstrap::{self, WindowRole};
use crate::cli::{CliArgs, ViewMode};
use crate::error::{CoreError, CoreResult};
use crate::scope::AssetScope;
use crate::settings::SettingsService;
use crate::store::{Session, Store, StoreData, WindowState};
use crate::themes::{self, ThemesDir};
use crate::trace::Trace;
use crate::watch::FileWatcher;
use crate::window::MAIN_LABEL;

/// NOTE: `Resized` はドラッグ中に毎フレーム発火するため、変化したときだけ送る。
pub const EVENT_WINDOW_MAXIMIZED: &str = "marxdown://window-maximized";

#[derive(Default)]
struct Record {
    maximized: Option<bool>,
    /// トレイメニューからの終了はフロントを経由しないため、Rust 側にも持つ。
    dirty: bool,
    drops: Vec<PathBuf>,
}

pub struct Windows {
    records: Mutex<HashMap<String, Record>>,
    focused: Mutex<String>,
    created: AtomicU64,
}

impl Default for Windows {
    fn default() -> Self {
        Self {
            records: Mutex::default(),
            focused: Mutex::new(MAIN_LABEL.to_owned()),
            created: AtomicU64::new(1),
        }
    }
}

impl Windows {
    fn record<T>(&self, label: &str, f: impl FnOnce(&mut Record) -> T) -> T {
        f(self
            .records
            .lock()
            .unwrap()
            .entry(label.to_owned())
            .or_default())
    }

    /// 前回から変わったかを返す。
    pub fn note_maximized(&self, label: &str, now: bool) -> bool {
        self.record(label, |r| r.maximized.replace(now) != Some(now))
    }

    pub fn set_dirty(&self, label: &str, dirty: bool) {
        self.record(label, |r| r.dirty = dirty);
    }

    pub fn is_window_dirty(&self, label: &str) -> bool {
        self.records
            .lock()
            .unwrap()
            .get(label)
            .is_some_and(|r| r.dirty)
    }

    pub fn dirty_label(&self) -> Option<String> {
        self.records
            .lock()
            .unwrap()
            .iter()
            .find(|(_, r)| r.dirty)
            .map(|(label, _)| label.clone())
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty_label().is_some()
    }

    pub fn forget(&self, label: &str) {
        self.records.lock().unwrap().remove(label);
    }

    pub fn note_drop(&self, label: &str, paths: Vec<PathBuf>) {
        self.record(label, |r| r.drops = paths);
    }

    pub fn dropped(&self, label: &str, requested: &[String]) -> CoreResult<Vec<PathBuf>> {
        self.record(label, |r| {
            requested
                .iter()
                .map(|path| {
                    r.drops
                        .iter()
                        .find(|known| known.as_os_str() == std::ffi::OsStr::new(path))
                        .cloned()
                        .ok_or_else(|| CoreError::OutOfScope(path.clone()))
                })
                .collect()
        })
    }

    pub fn note_focused(&self, label: &str) {
        label.clone_into(&mut self.focused.lock().unwrap());
    }

    pub fn focused_label(&self) -> String {
        self.focused.lock().unwrap().clone()
    }

    /// NOTE: `capabilities/default.json` が許可する形（`main-*`）でなければ、IPC が通らない。
    pub fn next_label(&self) -> String {
        let n = self.created.fetch_add(1, Ordering::Relaxed) + 1;
        format!("{MAIN_LABEL}-{n}")
    }
}

/// NOTE: 存在しないラベルを返すと、トレイに格納したウィンドウを戻せなくなる。
pub fn target<R: Runtime>(app: &AppHandle<R>) -> String {
    let focused = app.state::<Windows>().focused_label();
    if app.get_webview_window(&focused).is_some() {
        return focused;
    }
    if app.get_webview_window(MAIN_LABEL).is_some() {
        return MAIN_LABEL.to_owned();
    }

    app.webview_windows()
        .into_keys()
        .min()
        .unwrap_or_else(|| MAIN_LABEL.to_owned())
}

pub fn open_satellite(
    app: &AppHandle,
    paths: Vec<String>,
    mode: Option<ViewMode>,
    transfer: Option<u64>,
    placement: Option<WindowState>,
) -> tauri::Result<String> {
    let args = CliArgs {
        paths: paths.iter().map(PathBuf::from).collect(),
        mode,
        ..CliArgs::default()
    };
    let store = StoreData {
        session: Session::default(),
        ..app.state::<Store>().snapshot()
    };
    let settings = app.state::<SettingsService>().snapshot();
    let preview_theme = themes::find(
        app.state::<ThemesDir>().0.as_deref(),
        &settings.values.preview_theme,
    );

    let trace = Trace::start(Instant::now());
    let mut payload = bootstrap::build(&args, &trace, &store, &settings, preview_theme);
    payload.role = WindowRole::Satellite;
    payload.transfer = transfer;

    let label = app.state::<Windows>().next_label();
    crate::window::create(app, &label, &payload, placement)?;

    for dir in payload.readable_dirs() {
        app.state::<AssetScope>().allow(app, &dir);
    }
    Ok(label)
}

/// NOTE: 最大化されていると `capture` が最大化後の矩形を返すため、既定の大きさにする。
pub fn placement_at<R: Runtime>(source: Option<&WebviewWindow<R>>, x: f64, y: f64) -> WindowState {
    let (width, height) = source
        .and_then(crate::window::capture)
        .filter(|s| !s.maximized)
        .map(|s| (s.width, s.height))
        .unwrap_or((crate::window::DEFAULT_WIDTH, crate::window::DEFAULT_HEIGHT));

    WindowState {
        x,
        y,
        width,
        height,
        maximized: false,
    }
}

pub fn on_event(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    let windows = app.state::<Windows>();
    let label = window.label();

    match event {
        WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
            windows.note_drop(label, paths.clone());
        }
        // NOTE: `emit` は全ウィンドウへ配るため、`emit_to` を使う。
        WindowEvent::Resized(_) => {
            let now = window.is_maximized().unwrap_or(false);
            if windows.note_maximized(label, now) {
                let _ = window.emit_to(label, EVENT_WINDOW_MAXIMIZED, now);
            }
        }
        WindowEvent::Focused(true) => {
            windows.note_focused(label);
            crate::update::on_focus(app);
        }
        // 常駐するため、破棄しないと閉じたウィンドウのダーティが終了の確認に影響し続け、監視も増え続ける。
        WindowEvent::Destroyed => {
            windows.forget(label);
            app.state::<FileWatcher>().release_window(label);
            #[cfg(windows)]
            crate::snap_layouts::forget(app, label);
            // 表示を消す指示を送るウィンドウがもう無いため、ここで消す。
            if app.state::<crate::tab_drag::TabDrag>().forget(label) {
                #[cfg(windows)]
                let _ = app.run_on_main_thread(crate::drag_ghost::hide);
            }
        }
        // NOTE: 格納と `Ctrl+Q` ではこのイベントが発火しないため、位置の保存は `close.rs` でも行う（ADR-0007）。
        WindowEvent::CloseRequested { api, .. } if crate::close::on_close_requested(app, label) => {
            api.prevent_close();
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dirty_is_tracked_per_window() {
        let windows = Windows::default();

        windows.set_dirty("main", true);

        assert!(
            windows.is_dirty(),
            "どれか 1 つでもダーティなら終了時に確認する"
        );
        assert!(windows.is_window_dirty("main"));
        assert!(
            !windows.is_window_dirty("main-2"),
            "別のウィンドウの未保存は、こちらを閉じる判断に影響しない"
        );
        assert_eq!(windows.dirty_label().as_deref(), Some("main"));
    }

    #[test]
    fn a_closed_window_stops_blocking_quit() {
        let windows = Windows::default();
        windows.set_dirty("main-2", true);

        windows.forget("main-2");

        assert!(!windows.is_dirty());
        assert_eq!(windows.dirty_label(), None);
    }

    #[test]
    fn the_maximize_notice_is_decided_per_window() {
        let windows = Windows::default();

        assert!(windows.note_maximized("main", true), "初回は変化として扱う");
        assert!(
            !windows.note_maximized("main", true),
            "同じ値なら通知しない"
        );
        assert!(
            windows.note_maximized("main-2", true),
            "別のウィンドウの初回は、こちらの値に影響されない"
        );
    }

    #[test]
    fn additional_windows_get_capability_matching_labels() {
        let windows = Windows::default();

        assert_eq!(windows.next_label(), "main-2");
        assert_eq!(windows.next_label(), "main-3", "閉じても番号は戻さない");
    }

    #[test]
    fn only_paths_dropped_on_the_same_window_are_accepted() {
        let windows = Windows::default();
        windows.note_drop("main", vec![PathBuf::from("/a.md"), PathBuf::from("/b.md")]);

        assert_eq!(
            windows.dropped("main", &["/b.md".into()]).unwrap(),
            [PathBuf::from("/b.md")]
        );
        assert!(windows.dropped("main", &["/c.md".into()]).is_err());
        assert!(windows.dropped("main-2", &["/a.md".into()]).is_err());
    }
}
