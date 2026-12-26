use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::state::AppState;
use crate::window::MAIN_LABEL;

pub fn stashes_on_close<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.try_state::<AppState>()
        .map(|s| s.closes_to_tray())
        .unwrap_or(false)
}

pub(crate) fn save_window_state<R: Runtime>(app: &AppHandle<R>) {
    let Some(window) = app.get_webview_window(MAIN_LABEL) else {
        return;
    };
    let Some(captured) = crate::window::capture(&window) else {
        return;
    };
    if let Some(state) = app.try_state::<AppState>() {
        state.update_store(|s| s.window = Some(captured));
    }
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
    let label = crate::target_window(app);

    // 表示中でも「開く」は押せるため、除外しないと復帰時間の計測に 0ms 近い値が混ざる。
    let was_hidden = bring_forward(app, &label);

    if was_hidden {
        if let Some(state) = app.try_state::<AppState>() {
            let id = state.begin_warm();
            let _ = app.emit_to(label.as_str(), crate::EVENT_TRAY_RESUME, id);
        }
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
    let dirty = app
        .try_state::<AppState>()
        .map(|s| s.is_dirty())
        .unwrap_or(false);

    if !dirty {
        quit(app);
        return;
    }

    ask_then_quit(app.clone());
}

/// 本文を持つのはフロントだけなので、保存を依頼して戻る（ADR-0005）。
/// 保存に成功したらフロントがもう一度終了を要求する。
/// 失敗したら終了しない（N-REL-01）。
fn ask_then_quit<R: Runtime>(app: AppHandle<R>) {
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    // NOTE: `YesNoCancelCustom` の結果は常に `Custom(ラベル文字列)` で返るため、ラベルで判定する（tauri-plugin-dialog の仕様）。
    let text = crate::i18n::text();

    // NOTE: macOS の `Cmd+Q` はアプリのメニューとフロントの両方から届くことがあり、確認が二重に表示されうる。
    if let Some(state) = app.try_state::<AppState>() {
        if !state.begin_quit_prompt() {
            return;
        }
    }

    let target = app
        .try_state::<AppState>()
        .and_then(|s| s.dirty_labels().into_iter().next())
        .unwrap_or_else(|| MAIN_LABEL.to_owned());

    let handle = app.clone();
    app.dialog()
        .message(text.dirty_message)
        .title("Marxdown")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            text.save_and_quit.to_string(),
            text.quit_without_saving.to_string(),
            text.cancel.to_string(),
        ))
        .show_with_result(move |result| {
            if let Some(state) = handle.try_state::<AppState>() {
                state.end_quit_prompt();
            }
            match result {
                MessageDialogResult::Custom(label) if label == text.save_and_quit => {
                    if let Some(window) = handle.get_webview_window(&target) {
                        let _ = window.set_focus();
                    }
                    let _ = handle.emit_to(target.as_str(), crate::EVENT_SAVE_AND_QUIT, ());
                }
                MessageDialogResult::Custom(label) if label == text.quit_without_saving => {
                    quit(&handle)
                }
                _ => {}
            }
        });
}

pub fn on_close_requested<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    if label == MAIN_LABEL {
        save_window_state(app);
    }

    if app.webview_windows().len() > 1 {
        return close_one(app, label);
    }

    if label == MAIN_LABEL && stashes_on_close(app) {
        // 常駐の説明は生涯 1 回だけ表示する。
        // macOS では、ウィンドウを閉じても Dock に残るのが慣習のため説明しない（ADR-0028 §3.4）。
        let first_time = !cfg!(target_os = "macos")
            && app
                .try_state::<AppState>()
                .map(|s| !s.tray_intro_shown())
                .unwrap_or(false);

        if first_time {
            ask_then_stash(app.clone(), label.to_owned());
        } else {
            stash(app, label);
        }
        return true;
    }

    let dirty = app
        .try_state::<AppState>()
        .map(|s| s.is_dirty())
        .unwrap_or(false);

    if dirty {
        ask_then_quit(app.clone());
        return true;
    }
    false
}

fn close_one<R: Runtime>(app: &AppHandle<R>, label: &str) -> bool {
    let dirty = app
        .try_state::<AppState>()
        .map(|s| s.is_window_dirty(label))
        .unwrap_or(false);

    if !dirty {
        return false;
    }

    ask_then_close(app.clone(), label.to_owned());
    true
}

fn ask_then_close<R: Runtime>(app: AppHandle<R>, label: String) {
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };

    let text = crate::i18n::text();

    let handle = app.clone();
    app.dialog()
        .message(text.dirty_message)
        .title("Marxdown")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            text.save_and_close.to_string(),
            text.close_without_saving.to_string(),
            text.cancel.to_string(),
        ))
        .show_with_result(move |result| match result {
            MessageDialogResult::Custom(pressed) if pressed == text.save_and_close => {
                let _ = handle.emit_to(label.as_str(), crate::EVENT_SAVE_AND_CLOSE, ());
            }
            MessageDialogResult::Custom(pressed) if pressed == text.close_without_saving => {
                if let Some(state) = handle.try_state::<AppState>() {
                    state.set_dirty(&label, false);
                }
                if let Some(window) = handle.get_webview_window(&label) {
                    let _ = window.close();
                }
            }
            _ => {}
        });
}

fn ask_then_stash<R: Runtime>(app: AppHandle<R>, label: String) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

    if let Some(state) = app.try_state::<AppState>() {
        state.mark_tray_intro_shown();
    }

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
