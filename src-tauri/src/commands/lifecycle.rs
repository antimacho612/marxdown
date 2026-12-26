use std::time::Duration;

use tauri::{AppHandle, Manager, State, Window};
use tauri_plugin_dialog::DialogExt;

use crate::cli::CliArgs;
use crate::dialog::{self, DiscardChoice};
use crate::launch::{open_request, LaunchQueue, OpenRequest};
use crate::settings::SettingsService;
use crate::store::{Session, Store};
use crate::trace::{Mark, Trace, WarmStarts};
use crate::tray::{self, Residency};
use crate::window::MAIN_LABEL;
use crate::windows::Windows;

#[tauri::command]
pub fn ready(window: Window, args: State<'_, CliArgs>, trace: State<'_, Trace>) {
    let app = window.app_handle();
    let main = window.label() == MAIN_LABEL;
    if main {
        trace.mark("T9", None);
    }

    let background = main && args.background;
    if background {
        if !window.is_visible().unwrap_or(true) {
            if let Some(webview) = app.get_webview_window(window.label()) {
                crate::webview::suspend(&webview);
            }
        }
    } else {
        let _ = window.show();
        let _ = window.set_focus();
    }

    // NOTE: `hwnd()` はイベントループへの問い合わせであり、`setup()` の中では結果が返らないため、ここで実行する。
    #[cfg(windows)]
    crate::snap_layouts::install(app, window.label());

    if !main {
        return;
    }

    trace.flush("cold");
    if trace.exit_after() {
        exit_soon(app);
    }

    tray::start(app);
    crate::autostart::sync(
        &app.state::<SettingsService>().values(),
        app.state::<Residency>().available(),
    );
    crate::update::on_startup(app);
}

/// NOTE: 即座に終了すると WebView 側の後処理が実行されない。
fn exit_soon(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(50));
        app.exit(0);
    });
}

/// 購読より前に届いた「開く」要求は、イベントで送ると失われるため返り値で渡す。
/// NOTE: 呼んだ後に届いた要求はイベントで送るため、フロントは購読が済んでから呼ぶ。
#[tauri::command]
pub fn take_deferred_opens(window: Window, queue: State<'_, LaunchQueue>) -> Option<OpenRequest> {
    if window.label() != MAIN_LABEL {
        return None;
    }
    let paths = queue.opens.finish();
    (!paths.is_empty()).then(|| open_request(window.app_handle(), paths))
}

#[tauri::command]
pub fn store_set_session(
    window: Window,
    store: State<'_, Store>,
    paths: Vec<String>,
    active: usize,
) {
    // サテライトも書くと、復元される内容が操作の順序で変わる（ADR-0016）。
    if window.label() != MAIN_LABEL {
        return;
    }
    let session = Session { paths, active }.sanitized();
    store.update(|s| s.session = session);
}

#[tauri::command]
pub fn set_dirty(window: Window, windows: State<'_, Windows>, dirty: bool) {
    windows.set_dirty(window.label(), dirty);
}

#[tauri::command]
pub async fn confirm_discard(window: Window) -> DiscardChoice {
    let text = crate::i18n::text();
    let message = window.dialog().message(text.dirty_message).parent(&window);
    dialog::answer(|tx| {
        dialog::ask_unsaved(message, text.save, text.discard, move |choice| {
            let _ = tx.try_send(choice);
        });
    })
    .await
    .unwrap_or(DiscardChoice::Cancel)
}

#[tauri::command]
pub fn app_quit(app: AppHandle) {
    crate::close::request_quit(&app);
}

#[tauri::command]
pub fn report_trace(trace: State<'_, Trace>, marks: Vec<Mark>) {
    trace.extend(marks);
}

#[tauri::command]
pub fn warm_done(
    trace: State<'_, Trace>,
    warm: State<'_, WarmStarts>,
    request_id: u64,
    path: String,
    detail: String,
    kind: Option<String>,
) -> Option<f64> {
    let elapsed = warm.end(request_id)?;
    trace.append_warm(&serde_json::json!({
        "kind": kind.as_deref().unwrap_or("warm"),
        "requestId": request_id,
        "elapsedMs": elapsed,
        "path": path,
        "detail": detail,
    }));
    Some(elapsed)
}

/// 任意のパスへ書き込める経路を作らないため、書き出し先はフロントから受け取らない。
#[tauri::command]
pub fn bench_input_done(app: AppHandle, args: State<'_, CliArgs>, json: String) {
    let Some(out) = args.bench_input.as_ref() else {
        return;
    };

    if let Some(parent) = out.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Err(e) = std::fs::write(out, json) {
        eprintln!("[marxdown] 入力レスポンス計測の書き出しに失敗: {e}");
    }
    exit_soon(&app);
}
