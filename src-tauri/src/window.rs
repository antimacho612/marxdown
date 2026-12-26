//! `initialization_script` に bootstrap を載せるため、`tauri.conf.json` ではなくコードで生成する。

use tauri::{Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::bootstrap::Bootstrap;
use crate::store::WindowState;

pub const MAIN_LABEL: &str = "main";

pub const SHOW_FALLBACK_MS: u64 = 400;

pub const DEFAULT_WIDTH: f64 = 1000.0;
pub const DEFAULT_HEIGHT: f64 = 720.0;

/// タイトルバーをドラッグできない位置に復元しないための、モニタとの重なりの下限（論理 px）。
const MIN_VISIBLE: f64 = 80.0;

/// 追加ウィンドウを元のウィンドウからずらす量（論理 px）。
const CASCADE_OFFSET: f64 = 28.0;

/// NOTE: `label` は `capabilities/default.json` が許可する `main` か `main-*` でなければならない。
pub fn create(
    app: &tauri::AppHandle,
    label: &str,
    bootstrap: &Bootstrap,
    restore: Option<WindowState>,
) -> tauri::Result<WebviewWindow> {
    let script = crate::bootstrap::to_init_script(bootstrap);

    let mut builder = title_bar(
        WebviewWindowBuilder::new(app, label, WebviewUrl::default())
            .title("Marxdown")
            .min_inner_size(480.0, 360.0)
            .visible(false),
    )
    // NOTE: `disable_drag_drop_handler()` を呼ぶと、ドロップされたファイルの絶対パスを取得できない。
    .initialization_script(&script)
    // 本文のリンクによる遷移を発生させない（N-SEC-04 / ADR-0006）。
    .on_navigation(|url| {
        let own_host = matches!(
            url.host_str(),
            Some("tauri.localhost") | Some("localhost") | None
        );
        let own_page = matches!(url.path(), "" | "/" | "/index.html");

        if own_host && own_page {
            return true;
        }
        eprintln!("[marxdown] ナビゲーションを拒否: {url}");
        false
    });

    let restore = restore.filter(|s| is_on_some_monitor(app, s));
    if label == MAIN_LABEL {
        if let Some(state) = app.try_state::<crate::state::AppState>() {
            state.trace.mark("T2c", None);
        }
    }

    match restore {
        Some(state) => {
            builder = builder
                .inner_size(state.width, state.height)
                .position(state.x, state.y)
                .maximized(state.maximized);
        }
        None => {
            builder = builder.inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT).center();
        }
    }

    let window = builder.build()?;

    crate::webview::disable_default_context_menu(&window);

    let background = label == MAIN_LABEL
        && app
            .try_state::<crate::state::AppState>()
            .is_some_and(|s| s.args.background);
    if !background {
        spawn_show_fallback(app.clone(), label.to_string());
    }
    Ok(window)
}

#[cfg(windows)]
fn title_bar<'a>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle>,
) -> WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle> {
    builder
        .decorations(false)
        // NOTE: `decorations(false)` では、`shadow(true)` が無いと影と Windows 11 の角丸が表示されない。
        .shadow(true)
}

#[cfg(target_os = "macos")]
fn title_bar<'a>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle>,
) -> WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle> {
    builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn title_bar<'a>(
    builder: WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle>,
) -> WebviewWindowBuilder<'a, tauri::Wry, tauri::AppHandle> {
    builder
}

fn is_on_some_monitor(app: &tauri::AppHandle, state: &WindowState) -> bool {
    let Ok(monitors) = app.available_monitors() else {
        return false;
    };

    monitors.iter().any(|m| {
        let scale = m.scale_factor();
        let pos = m.position().to_logical::<f64>(scale);
        let size = m.size().to_logical::<f64>(scale);

        let overlap_x = (state.x + state.width).min(pos.x + size.width) - state.x.max(pos.x);
        let overlap_y = (state.y + state.height).min(pos.y + size.height) - state.y.max(pos.y);

        overlap_x >= MIN_VISIBLE && overlap_y >= MIN_VISIBLE
    })
}

pub fn cascade_from<R: tauri::Runtime>(source: &WebviewWindow<R>) -> Option<WindowState> {
    let base = capture(source)?;
    if base.maximized {
        return None;
    }
    Some(WindowState {
        x: base.x + CASCADE_OFFSET,
        y: base.y + CASCADE_OFFSET,
        ..base
    })
}

/// NOTE: Tauri は最大化する前の矩形を公開していないため、最大化した状態ごと復元する。
pub fn capture<R: tauri::Runtime>(window: &WebviewWindow<R>) -> Option<WindowState> {
    let scale = window.scale_factor().ok()?;
    let position = window.outer_position().ok()?.to_logical::<f64>(scale);
    let size = window.inner_size().ok()?.to_logical::<f64>(scale);

    // NOTE: 最小化中の座標を保存すると復元に失敗する。
    if window.is_minimized().unwrap_or(false) {
        return None;
    }

    Some(WindowState {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
        maximized: window.is_maximized().unwrap_or(false),
    })
}

/// `ready` が届かない場合に備え、1 回だけのタイマーで表示する。
fn spawn_show_fallback(app: tauri::AppHandle, label: String) {
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(SHOW_FALLBACK_MS));
        if let Some(w) = app.get_webview_window(&label) {
            if w.is_visible().unwrap_or(false) {
                return;
            }
            let _ = w.show();
            let _ = w.set_focus();
        }
    });
}
