use std::sync::OnceLock;

use tauri::menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Manager, Runtime};

use crate::state::AppState;

const ID_QUIT: &str = "app:quit";

pub fn on_opened<R: Runtime>(app: &AppHandle<R>, urls: Vec<tauri::Url>) {
    let paths: Vec<String> = urls
        .iter()
        .filter_map(|url| url.to_file_path().ok())
        .map(|path| path.display().to_string())
        .collect();
    if paths.is_empty() {
        return;
    }
    let Some(state) = app.try_state::<AppState>() else {
        return;
    };
    if let Some(paths) = state.defer_open(paths) {
        crate::close::restore(app);
        crate::forward_open(app, paths);
    }
}

pub fn on_reopen<R: Runtime>(app: &AppHandle<R>, has_visible_windows: bool) {
    if !has_visible_windows {
        crate::close::restore(app);
    }
}

/// NOTE: WKWebView は、編集メニューが無いと `Cmd+C` / `Cmd+V` / `Cmd+A` が動作しない。
pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let text = crate::i18n::text();
    let quit = MenuItem::with_id(app, ID_QUIT, text.menu_quit, true, Some("CmdOrCtrl+Q"))?;
    let app_menu = Submenu::with_items(
        app,
        "Marxdown",
        true,
        &[
            &PredefinedMenuItem::hide(app, Some(text.menu_hide))?,
            &PredefinedMenuItem::hide_others(app, Some(text.menu_hide_others))?,
            &PredefinedMenuItem::show_all(app, Some(text.menu_show_all))?,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        text.menu_edit,
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(text.menu_undo))?,
            &PredefinedMenuItem::redo(app, Some(text.menu_redo))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some(text.menu_cut))?,
            &PredefinedMenuItem::copy(app, Some(text.menu_copy))?,
            &PredefinedMenuItem::paste(app, Some(text.menu_paste))?,
            &PredefinedMenuItem::select_all(app, Some(text.menu_select_all))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        text.menu_window,
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(text.menu_minimize))?,
            &PredefinedMenuItem::maximize(app, Some(text.menu_zoom))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, Some(text.menu_fullscreen))?,
        ],
    )?;
    Menu::with_items(app, &[&app_menu, &edit, &window])
}

pub fn on_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    if event.id().as_ref() == ID_QUIT {
        crate::close::request_quit(app);
    }
}

static APP: OnceLock<AppHandle> = OnceLock::new();

/// HACK: tao 0.37 のデリゲートは `applicationShouldTerminate:` を実装しておらず、Dock やログアウトからの終了で未保存の確認を通らない。
/// デリゲートのクラスへメソッドを追加する。
pub fn guard_termination(app: &AppHandle) {
    use objc2::runtime::{AnyClass, Imp, Sel};
    use objc2::{sel, MainThreadMarker};
    use objc2_app_kit::NSApplication;

    let _ = APP.set(app.clone());
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let ns_app = NSApplication::sharedApplication(mtm);
    let Some(delegate) = ns_app.delegate() else {
        return;
    };
    let object: &objc2::runtime::AnyObject = delegate.as_ref();
    let class: *const AnyClass = object.class();

    let reply: extern "C-unwind" fn(
        &objc2::runtime::AnyObject,
        Sel,
        *mut objc2::runtime::AnyObject,
    ) -> usize = should_terminate;
    // SAFETY: 型エンコーディング（`Q@:@`）は `reply` の引数と戻り値に一致している。
    let added = unsafe {
        objc2::ffi::class_addMethod(
            class.cast_mut(),
            sel!(applicationShouldTerminate:),
            std::mem::transmute::<
                extern "C-unwind" fn(
                    &objc2::runtime::AnyObject,
                    Sel,
                    *mut objc2::runtime::AnyObject,
                ) -> usize,
                Imp,
            >(reply),
            c"Q@:@".as_ptr(),
        )
    };
    if !added.as_bool() {
        eprintln!("[marxdown] Dock からの終了を確認へ通せなかった");
        return;
    }
    // NOTE: 応答するメソッドは設定時に AppKit が記憶するため、同じデリゲートを設定し直す。
    let handle = app.clone();
    std::thread::spawn(move || {
        let _ = handle.run_on_main_thread(|| {
            let Some(mtm) = MainThreadMarker::new() else {
                return;
            };
            let ns_app = NSApplication::sharedApplication(mtm);
            if let Some(delegate) = ns_app.delegate() {
                ns_app.setDelegate(Some(&delegate));
            }
        });
    });
}

const TERMINATE_CANCEL: usize = 0;
const TERMINATE_NOW: usize = 1;

/// NOTE: 変更が無いときに止めてから自分で終了すると、ログアウトが取り消される。
extern "C-unwind" fn should_terminate(
    _this: &objc2::runtime::AnyObject,
    _cmd: objc2::runtime::Sel,
    _sender: *mut objc2::runtime::AnyObject,
) -> usize {
    let Some(app) = APP.get() else {
        return TERMINATE_NOW;
    };
    let dirty = app
        .try_state::<AppState>()
        .is_some_and(|state| state.is_dirty());
    if !dirty {
        crate::close::save_window_state(app);
        return TERMINATE_NOW;
    }
    let app = app.clone();
    std::thread::spawn(move || crate::close::request_quit(&app));
    TERMINATE_CANCEL
}

/// NOTE: Finder から起動したプロセスには `LANG` が無いため、環境変数では判定できない。
pub fn prefers_japanese() -> bool {
    objc2_foundation::NSLocale::preferredLanguages()
        .firstObject()
        .is_some_and(|lang| lang.to_string().starts_with("ja"))
}

pub fn os_version() -> String {
    let version = objc2_foundation::NSProcessInfo::processInfo().operatingSystemVersionString();
    format!(
        "macOS {}",
        version.to_string().trim_start_matches("Version ")
    )
}
