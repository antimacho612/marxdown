use std::path::Path;
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::cli::{self, ViewMode};
use crate::trace::WarmStarts;
use crate::transfer::{send_tab, TabArrival, Transfers};
use crate::{close, stdin, windows};

pub const EVENT_OPEN_REQUEST: &str = "marxdown://open-request";

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct OpenRequest {
    pub request_id: u64,
    pub paths: Vec<String>,
    pub mode: Option<ViewMode>,
    pub trace: bool,
}

/// フロントが購読する前に送ったイベントは失われるため、購読が済むまで要求を溜める。
#[derive(Default)]
pub struct LaunchQueue {
    pub opens: Deferred<String>,
    /// 標準入力の本文を指す、`Transfers` の ID。
    pub transfers: Deferred<u64>,
}

/// 購読が済むと `None` になり、以後は溜めない。
pub struct Deferred<T>(Mutex<Option<Vec<T>>>);

impl<T> Default for Deferred<T> {
    fn default() -> Self {
        Self(Mutex::new(Some(Vec::new())))
    }
}

impl<T> Deferred<T> {
    /// 購読が済んでいれば、溜めずに返す。
    pub fn defer(&self, items: Vec<T>) -> Option<Vec<T>> {
        match self.0.lock().unwrap().as_mut() {
            Some(queue) => {
                queue.extend(items);
                None
            }
            None => Some(items),
        }
    }

    pub fn finish(&self) -> Vec<T> {
        self.0.lock().unwrap().take().unwrap_or_default()
    }

    #[cfg(any(target_os = "macos", test))]
    pub fn take(&self) -> Vec<T> {
        self.0
            .lock()
            .unwrap()
            .as_mut()
            .map(std::mem::take)
            .unwrap_or_default()
    }
}

pub fn open_request<R: Runtime>(app: &AppHandle<R>, paths: Vec<String>) -> OpenRequest {
    OpenRequest {
        request_id: app.state::<WarmStarts>().begin(),
        paths,
        mode: None,
        trace: false,
    }
}

pub fn forward_open<R: Runtime>(app: &AppHandle<R>, paths: Vec<String>) {
    let request = open_request(app, paths);
    let _ = app.emit_to(windows::target(app).as_str(), EVENT_OPEN_REQUEST, &request);
}

pub fn on_second_instance<R: Runtime>(app: &AppHandle<R>, argv: Vec<String>, cwd: String) {
    let forwarded = cli::parse(
        &argv.into_iter().skip(1).collect::<Vec<_>>(),
        Path::new(&cwd),
    );
    if forwarded.background {
        return;
    }

    let queue = app.state::<LaunchQueue>();
    let paths = forwarded
        .paths
        .iter()
        .map(|p| p.display().to_string())
        .collect::<Vec<_>>();

    let request = queue.opens.defer(paths).map(|paths| OpenRequest {
        mode: forwarded.mode,
        trace: forwarded.trace_startup.is_some(),
        ..open_request(app, paths)
    });
    close::restore(app);
    let target = windows::target(app);
    if let Some(request) = request {
        let _ = app.emit_to(target.as_str(), EVENT_OPEN_REQUEST, &request);
    }

    // 失敗を表示する画面がまだ無いため、標準エラーへ書く。
    if let Some(file) = forwarded.stdin_file.as_deref() {
        match stdin::take(file) {
            Ok(transfer) => {
                let id = app.state::<Transfers>().stash(transfer);
                for id in queue.transfers.defer(vec![id]).unwrap_or_default() {
                    send_tab(app, &target, &TabArrival::of_transfer(id));
                }
            }
            Err(e) => eprintln!("[marxdown] 標準入力を開けませんでした: {e}"),
        }
    }
}

/// Finder から開いたファイルで、起動時のペイロードを作り直す。
#[cfg(target_os = "macos")]
pub fn payload_for_opened(app: &AppHandle, paths: Vec<String>) -> crate::bootstrap::Bootstrap {
    use crate::settings::SettingsService;
    use crate::themes::{self, ThemesDir};

    let args = cli::CliArgs {
        paths: paths.iter().map(std::path::PathBuf::from).collect(),
        ..app.state::<cli::CliArgs>().inner().clone()
    };
    let settings = app.state::<SettingsService>().snapshot();
    let preview_theme = themes::find(
        app.state::<ThemesDir>().0.as_deref(),
        &settings.values.preview_theme,
    );
    crate::bootstrap::build(
        &args,
        &app.state::<crate::trace::Trace>(),
        &app.state::<crate::store::Store>().snapshot(),
        &settings,
        preview_theme,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_are_deferred_until_taken_and_then_forwarded() {
        let opens = Deferred::default();

        assert_eq!(opens.defer(vec!["a.md"]), None);
        assert_eq!(
            opens.take(),
            ["a.md"],
            "受け取っても、購読が済むまでは溜め続ける"
        );

        assert_eq!(opens.defer(vec!["b.md"]), None);
        assert_eq!(opens.defer(vec!["c.md"]), None);
        assert_eq!(opens.finish(), ["b.md", "c.md"]);

        assert_eq!(opens.defer(vec!["d.md"]), Some(vec!["d.md"]));
        assert!(opens.finish().is_empty());
        assert!(opens.take().is_empty());
    }
}
