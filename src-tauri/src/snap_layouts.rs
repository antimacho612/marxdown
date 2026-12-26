//! HACK: `decorations: false` では、`WM_NCHITTEST` に `HTMAXBUTTON` を返す領域が無く Snap Layouts が表示されない。
//! クライアント領域は WebView2 の子ウィンドウが覆うため、最大化ボタンに重なる `WS_CHILD` を作って応答する。
//! この領域にはマウスイベントが届かないため、ホバーとクリックもここで処理する。
//! 失敗しても、フライアウトが表示されないだけにとどめる。
#![cfg(windows)]

use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, Once};

use tauri::{Emitter, WebviewWindow};
use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::Graphics::Gdi::{GetStockObject, HBRUSH, NULL_BRUSH};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::HiDpi::GetDpiForWindow;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT,
};
use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, GetParent, GetWindowLongPtrW, IsZoomed, PostMessageW,
    RegisterClassExW, SetWindowLongPtrW, SetWindowPos, ShowWindow, CREATESTRUCTW, GWLP_USERDATA,
    HTMAXBUTTON, HWND_TOP, SC_MAXIMIZE, SC_RESTORE, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
    SWP_SHOWWINDOW, SW_HIDE, WINDOW_EX_STYLE, WM_DPICHANGED, WM_ERASEBKGND, WM_NCCREATE,
    WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP, WM_NCMOUSELEAVE, WM_NCMOUSEMOVE,
    WM_SIZE, WM_SYSCOMMAND, WNDCLASSEXW, WS_CHILD, WS_CLIPSIBLINGS,
};

pub const EVENT_MAXIMIZE_HOVER: &str = "marxdown://maximize-hover";

const OVERLAY_CLASS: PCWSTR = w!("MarxdownSnapOverlay");

const PARENT_SUBCLASS_ID: usize = 0x6d78_0001;

const BASE_DPI: f64 = 96.0;

pub struct SnapTarget {
    rect: AtomicU64,
    hovered: AtomicBool,
    pressed: AtomicBool,
    installed: AtomicBool,
    overlay: AtomicIsize,
    window: WebviewWindow,
}

impl SnapTarget {
    fn rect(&self) -> (f64, f64, f64, f64) {
        let packed = self.rect.load(Ordering::Relaxed);
        let at = |shift: u32| ((packed >> shift) & 0xffff) as f64;
        (at(48), at(32), at(16), at(0))
    }

    fn store_rect(&self, x: f64, y: f64, width: f64, height: f64) {
        let clamp = |v: f64| -> u64 {
            if v.is_finite() {
                v.round().clamp(0.0, 65_535.0) as u64
            } else {
                0
            }
        };
        let packed = (clamp(x) << 48) | (clamp(y) << 32) | (clamp(width) << 16) | clamp(height);
        self.rect.store(packed, Ordering::Relaxed);
    }

    fn overlay(&self) -> Option<HWND> {
        match self.overlay.load(Ordering::Relaxed) {
            0 => None,
            raw => Some(HWND(raw as *mut c_void)),
        }
    }

    /// NOTE: `set_target` は IPC のスレッドから呼ばれるため、ウィンドウを同期で移動しない。
    fn reposition(&self, parent: HWND) {
        let Some(overlay) = self.overlay() else {
            return;
        };

        let (x, y, width, height) = self.rect();
        if width <= 0.0 || height <= 0.0 {
            let _ = unsafe { ShowWindow(overlay, SW_HIDE) };
            return;
        }

        let dpi = unsafe { GetDpiForWindow(parent) };
        let scale = if dpi == 0 {
            1.0
        } else {
            f64::from(dpi) / BASE_DPI
        };
        let px = |v: f64| (v * scale).round() as i32;

        let _ = unsafe {
            SetWindowPos(
                overlay,
                Some(HWND_TOP),
                px(x),
                px(y),
                px(width),
                px(height),
                SWP_ASYNCWINDOWPOS | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            )
        };
    }

    /// NOTE: `emit` は全ウィンドウへ配るため、`emit_to` を使う。
    fn set_hovered(&self, overlay: HWND, now: bool) {
        if self.hovered.swap(now, Ordering::Relaxed) == now {
            return;
        }
        if now {
            track_leave(overlay);
        }
        let _ = self
            .window
            .emit_to(self.window.label(), EVENT_MAXIMIZE_HOVER, now);
    }
}

#[derive(Default)]
struct SnapTargets(Mutex<HashMap<String, Arc<SnapTarget>>>);

impl SnapTargets {
    fn get(app: &tauri::AppHandle, label: &str) -> Option<Arc<SnapTarget>> {
        let targets = tauri::Manager::try_state::<SnapTargets>(app)?;
        let map = targets.0.lock().ok()?;
        map.get(label).cloned()
    }
}

/// 要求しないと `WM_NCMOUSELEAVE` が届かず、ホバー表示が残る。
fn track_leave(hwnd: HWND) {
    let mut tme = TRACKMOUSEEVENT {
        cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
        dwFlags: TME_LEAVE | TME_NONCLIENT,
        hwndTrack: hwnd,
        dwHoverTime: 0,
    };
    let _ = unsafe { TrackMouseEvent(&mut tme) };
}

/// NOTE: 矩形は `install` より前に届くため、受け皿だけを先に用意する。
pub fn prepare(app: &tauri::AppHandle, window: &WebviewWindow) {
    if tauri::Manager::try_state::<SnapTargets>(app).is_none() {
        tauri::Manager::manage(app, SnapTargets::default());
    }

    let Some(targets) = tauri::Manager::try_state::<SnapTargets>(app) else {
        return;
    };
    let Ok(mut map) = targets.0.lock() else {
        return;
    };

    map.entry(window.label().to_owned()).or_insert_with(|| {
        Arc::new(SnapTarget {
            rect: AtomicU64::new(0),
            hovered: AtomicBool::new(false),
            pressed: AtomicBool::new(false),
            installed: AtomicBool::new(false),
            overlay: AtomicIsize::new(0),
            window: window.clone(),
        })
    });
}

pub fn forget(app: &tauri::AppHandle, label: &str) {
    let Some(targets) = tauri::Manager::try_state::<SnapTargets>(app) else {
        return;
    };
    let Ok(mut map) = targets.0.lock() else {
        return;
    };
    map.remove(label);
}

/// NOTE: `hwnd()` が必要なため、`ready` の `show()` の後に呼ぶ。
pub fn install(app: &tauri::AppHandle, label: &str) {
    let Some(target) = SnapTargets::get(app, label) else {
        eprintln!("[marxdown] Snap Layouts: 受け皿が無いので諦める（{label}）");
        return;
    };

    if target.installed.swap(true, Ordering::Relaxed) {
        return;
    }

    let Ok(parent) = target.window.hwnd() else {
        target.installed.store(false, Ordering::Relaxed);
        eprintln!("[marxdown] Snap Layouts: HWND を取得できないので諦める");
        return;
    };

    register_class();

    let raw = Arc::into_raw(Arc::clone(&target)) as *const c_void;

    let created = unsafe {
        CreateWindowExW(
            WINDOW_EX_STYLE(0),
            OVERLAY_CLASS,
            PCWSTR::null(),
            WS_CHILD | WS_CLIPSIBLINGS,
            0,
            0,
            0,
            0,
            Some(parent),
            None,
            None,
            Some(raw),
        )
    };

    let Ok(overlay) = created else {
        drop(unsafe { Arc::from_raw(raw as *const SnapTarget) });
        target.installed.store(false, Ordering::Relaxed);
        eprintln!("[marxdown] Snap Layouts: オーバーレイを作れないので諦める");
        return;
    };

    target.overlay.store(overlay.0 as isize, Ordering::Relaxed);

    let parent_raw = Arc::into_raw(Arc::clone(&target)) as usize;
    let followed =
        unsafe { SetWindowSubclass(parent, Some(parent_proc), PARENT_SUBCLASS_ID, parent_raw) };
    if !followed.as_bool() {
        drop(unsafe { Arc::from_raw(parent_raw as *const SnapTarget) });
        eprintln!("[marxdown] Snap Layouts: 位置の追従だけ諦める（フライアウトは出る）");
    }

    target.reposition(parent);
}

pub fn set_target(app: &tauri::AppHandle, label: &str, x: f64, y: f64, width: f64, height: f64) {
    let Some(target) = SnapTargets::get(app, label) else {
        return;
    };

    target.store_rect(x, y, width, height);

    if let Some(overlay) = target.overlay() {
        if let Ok(parent) = unsafe { GetParent(overlay) } {
            target.reposition(parent);
        }
    }
}

fn register_class() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| {
        let instance = unsafe { GetModuleHandleW(None) }.unwrap_or_default();
        let class = WNDCLASSEXW {
            cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
            lpfnWndProc: Some(overlay_proc),
            hInstance: instance.into(),
            hbrBackground: HBRUSH(unsafe { GetStockObject(NULL_BRUSH) }.0),
            lpszClassName: OVERLAY_CLASS,
            ..Default::default()
        };
        unsafe { RegisterClassExW(&class) };
    });
}

unsafe extern "system" fn overlay_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == WM_NCCREATE {
        let create = lparam.0 as *const CREATESTRUCTW;
        if !create.is_null() {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, (*create).lpCreateParams as isize);
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let data = GetWindowLongPtrW(hwnd, GWLP_USERDATA);
    if data == 0 {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }
    let target = &*(data as *const SnapTarget);

    match msg {
        WM_NCHITTEST => LRESULT(HTMAXBUTTON as isize),

        WM_NCMOUSEMOVE => {
            target.set_hovered(hwnd, true);
            LRESULT(0)
        }

        WM_NCMOUSELEAVE => {
            target.set_hovered(hwnd, false);
            target.pressed.store(false, Ordering::Relaxed);
            LRESULT(0)
        }

        // NOTE: 既定の処理に渡すと、Windows が最大化ボタンの押下描画を開始する。
        WM_NCLBUTTONDOWN => {
            target.pressed.store(true, Ordering::Relaxed);
            LRESULT(0)
        }

        WM_NCLBUTTONUP => {
            if target.pressed.swap(false, Ordering::Relaxed) {
                if let Ok(parent) = GetParent(hwnd) {
                    let command = if IsZoomed(parent).as_bool() {
                        SC_RESTORE
                    } else {
                        SC_MAXIMIZE
                    };
                    // NOTE: ウィンドウプロシージャから Tauri の同期 API を呼ぶとイベントループが再入するため、`WM_SYSCOMMAND` を送る。
                    let _ = PostMessageW(
                        Some(parent),
                        WM_SYSCOMMAND,
                        WPARAM(command as usize),
                        LPARAM(0),
                    );
                }
            }
            LRESULT(0)
        }

        // NOTE: 描画すると WebView の表示が隠れる。
        WM_ERASEBKGND => LRESULT(1),

        WM_NCDESTROY => {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            let result = DefWindowProcW(hwnd, msg, wparam, lparam);
            drop(Arc::from_raw(data as *const SnapTarget));
            result
        }

        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

unsafe extern "system" fn parent_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    data: usize,
) -> LRESULT {
    let target = &*(data as *const SnapTarget);

    match msg {
        WM_SIZE | WM_DPICHANGED => {
            target.reposition(hwnd);
            DefSubclassProc(hwnd, msg, wparam, lparam)
        }

        WM_NCDESTROY => {
            let _ = RemoveWindowSubclass(hwnd, Some(parent_proc), PARENT_SUBCLASS_ID);
            let result = DefSubclassProc(hwnd, msg, wparam, lparam);
            drop(Arc::from_raw(data as *const SnapTarget));
            result
        }

        _ => DefSubclassProc(hwnd, msg, wparam, lparam),
    }
}
