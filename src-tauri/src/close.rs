use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Emitter, Manager, Runtime};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::dialog::{ask_unsaved, DiscardChoice};
use crate::settings::SettingsService;
use crate::store::Store;
use crate::trace::WarmStarts;
use crate::tray::Residency;
use crate::window::MAIN_LABEL;
use crate::windows::{self, Windows};

pub const EVENT_TRAY_RESUME: &str = "marxdown://tray-resume";

pub const EVENT_SAVE_AND_QUIT: &str = "marxdown://save-and-quit";

pub const EVENT_SAVE_AND_CLOSE: &str = "marxdown://save-and-close";

/// 終了の確認を表示しているか。
#[derive(Default)]
pub struct QuitPrompt(AtomicBool);

fn stashes_on_close<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.state::<Residency>().available()
        && app.state::<SettingsService>().values().window_close_to_tray
}

pub(crate) fn save_window_state<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window(MAIN_LABEL) else {
        return;
    };
    let Some(captured) = crate::window::capture(&window) else {
        return;
    };
    app.state::<Store>().update(|s| s.window = Some(captured));
}

/// NOTE: `hide()` より先にサスペンドすると `ERROR_INVALID_STATE` で失敗する。
pub fn stash<R: Runtime>(app: &AppHandle<R>, label: &str) {
    save_window_state(app);

    let Some(window) = app.get_webview_window(label) else {
        return;
    };
    let _ = window.hide();
    crate::webview::suspend(&window);
}

/// NOTE: `unminimize` を省くと、最小化した状態で格納したウィンドウがタスクバーで最小化されたまま戻る。
pub fn restore<R: Runtime>(app: &AppHandle<R>) {
    let label = windows::target(app);

    // 表示中でも「開く」は押せるため、除外しないと復帰時間の計測に 0ms 近い値が混ざる。
    let was_hidden = bring_forward(app, &label);

    if was_hidden {
        let id = app.state::<WarmStarts>().begin();
        let _ = app.emit_to(label.as_str(), EVENT_TRAY_RESUME, id);
    }
}

pub fn bring_forward<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    let Some(window) = app.get_webview_window(label) else {
        return false;
    };

    let was_hidden = !window.is_visible().unwrap_or(true);

    // NOTE: サスペンド時に false にした `IsVisible` を戻さないと、内容が描画されない。
    crate::webview::resume(&window);
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
    was_hidden
}

pub fn quit<R: Runtime>(app: &AppHandle<R>) {
    save_window_state(app);
    app.exit(0);
}

/// トレイメニューからの終了はフロントを経由しないため、確認は Rust 側で行う（ADR-0007）。
pub fn request_quit<R: Runtime>(app: &AppHandle<R>) {
    if app.state::<Windows>().is_dirty() {
        ask_then_quit(app);
    } else {
        quit(app);
    }
}

/// 本文を持つのはフロントだけなので、保存を依頼して戻る（ADR-0005）。
/// 保存に成功したらフロントがもう一度終了を要求する。
/// 失敗したら終了しない（N-REL-01）。
fn ask_then_quit<R: Runtime>(app: &AppHandle<R>) {
    // NOTE: macOS の `Cmd+Q` はアプリのメニューとフロントの両方から届くことがあり、確認が二重に表示されうる。
    if app.state::<QuitPrompt>().0.swap(true, Ordering::SeqCst) {
        return;
    }

    let target = app
        .state::<Windows>()
        .dirty_label()
        .unwrap_or_else(|| MAIN_LABEL.to_owned());

    let text = crate::i18n::text();
    let handle = app.clone();
    ask_unsaved(
        app.dialog().message(text.dirty_message),
        text.save_and_quit,
        text.quit_without_saving,
        move |choice| {
            handle
                .state::<QuitPrompt>()
                .0
                .store(false, Ordering::SeqCst);
            match choice {
                DiscardChoice::Save => {
                    if let Some(window) = handle.get_webview_window(&target) {
                        let _ = window.set_focus();
                    }
                    let _ = handle.emit_to(target.as_str(), EVENT_SAVE_AND_QUIT, ());
                }
                DiscardChoice::Discard => quit(&handle),
                DiscardChoice::Cancel => {}
            }
        },
    );
}

pub fn on_close_requested<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    if label == MAIN_LABEL {
        save_window_state(app);
    }

    if app.webview_windows().len() > 1 {
        let dirty = app.state::<Windows>().is_window_dirty(label);
        if dirty {
            ask_then_close(app, label.to_owned());
        }
        return dirty;
    }

    if label == MAIN_LABEL && stashes_on_close(app) {
        // 常駐の説明は生涯 1 回だけ表示する。
        // macOS では、ウィンドウを閉じても Dock に残るのが慣習のため説明しない（ADR-0028 §3.4）。
        let first_time =
            !cfg!(target_os = "macos") && !app.state::<Store>().read(|s| s.tray_intro_shown);

        if first_time {
            ask_then_stash(app, label.to_owned());
        } else {
            stash(app, label);
        }
        return true;
    }

    if app.state::<Windows>().is_dirty() {
        ask_then_quit(app);
        return true;
    }
    false
}

fn ask_then_close<R: Runtime>(app: &AppHandle<R>, label: String) {
    let text = crate::i18n::text();
    let handle = app.clone();
    ask_unsaved(
        app.dialog().message(text.dirty_message),
        text.save_and_close,
        text.close_without_saving,
        move |choice| match choice {
            DiscardChoice::Save => {
                let _ = handle.emit_to(label.as_str(), EVENT_SAVE_AND_CLOSE, ());
            }
            DiscardChoice::Discard => {
                handle.state::<Windows>().set_dirty(&label, false);
                if let Some(window) = handle.get_webview_window(&label) {
                    let _ = window.close();
                }
            }
            DiscardChoice::Cancel => {}
        },
    );
}

fn ask_then_stash<R: Runtime>(app: &AppHandle<R>, label: String) {
    app.state::<Store>().update(|s| s.tray_intro_shown = true);

    let text = crate::i18n::text();
    let handle = app.clone();
    app.dialog()
        .message(text.tray_intro)
        .title("Marxdown")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom(
            text.tray_intro_stash.to_string(),
            text.tray_intro_quit.to_string(),
        ))
        .show(move |stash_it| {
            if stash_it {
                stash(&handle, &label);
            } else {
                quit(&handle);
            }
        });
}
