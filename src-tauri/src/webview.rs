//! トレイ格納中は、破棄して再初期化を発生させるのではなく [`ICoreWebView2_3::TrySuspend`] でサスペンドする（ADR-0007）。
//! best effort であり、失敗する可能性がある。
//! [`ICoreWebView2_3::TrySuspend`]: https://learn.microsoft.com/microsoft-edge/webview2/reference/win32/icorewebview2_3

use tauri::{Runtime, WebviewWindow};

/// デバッグビルドでは「開発者ツールで調査する」を残すため、何もしない。
#[cfg(windows)]
pub fn disable_default_context_menu<R: Runtime>(window: &WebviewWindow<R>) {
    if cfg!(debug_assertions) {
        return;
    }

    let _ = window.with_webview(|webview| {
        let controller = webview.controller();
        unsafe {
            let Ok(core) = controller.CoreWebView2() else {
                return;
            };
            let Ok(settings) = core.Settings() else {
                return;
            };
            let _ = settings.SetAreDefaultContextMenusEnabled(false);
        }
    });
}

#[cfg(not(windows))]
pub fn disable_default_context_menu<R: Runtime>(_window: &WebviewWindow<R>) {}

/// NOTE: `hide()` の後に呼ぶ。
#[cfg(windows)]
pub fn suspend<R: Runtime>(window: &WebviewWindow<R>) {
    let _ = window.with_webview(|webview| {
        use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
        use webview2_com::TrySuspendCompletedHandler;
        use windows::core::Interface;

        let controller = webview.controller();
        unsafe {
            // NOTE: `IsVisible` が false でないと、`TrySuspend` が `ERROR_INVALID_STATE` で失敗する。
            if controller.SetIsVisible(false).is_err() {
                return;
            }
            let Ok(core) = controller.CoreWebView2() else {
                return;
            };
            let Ok(core3) = core.cast::<ICoreWebView2_3>() else {
                return;
            };
            let handler = TrySuspendCompletedHandler::create(Box::new(|result, succeeded| {
                if result.is_err() || !succeeded {
                    eprintln!("[marxdown] WebView2 のサスペンドに失敗（格納は継続）");
                }
                Ok(())
            }));
            let _ = core3.TrySuspend(&handler);
        }
    });
}

/// NOTE: `suspend` で false にした `IsVisible` を戻さないと、内容が描画されない。
#[cfg(windows)]
pub fn resume<R: Runtime>(window: &WebviewWindow<R>) {
    let _ = window.with_webview(|webview| {
        let controller = webview.controller();
        unsafe {
            let _ = controller.SetIsVisible(true);
        }
    });
}

#[cfg(not(windows))]
pub fn suspend<R: Runtime>(_window: &WebviewWindow<R>) {}

#[cfg(not(windows))]
pub fn resume<R: Runtime>(_window: &WebviewWindow<R>) {}
