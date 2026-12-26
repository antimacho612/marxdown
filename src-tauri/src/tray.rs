use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::store::Store;

pub const EVENT_TRAY_OPEN: &str = "marxdown://tray-open";

pub const TRAY_ID: &str = "marxdown-tray";

const ID_OPEN: &str = "tray:open";
const ID_QUIT: &str = "tray:quit";
const PREFIX_RECENT: &str = "tray:recent:";

const TRAY_RECENT_SHOWN: usize = 5;

/// 格納したウィンドウを戻す手段があるか。
/// 無い環境で隠すと、見えないプロセスが残る（ADR-0028 §3.4）。
pub struct Residency(AtomicBool);

impl Default for Residency {
    fn default() -> Self {
        Self(AtomicBool::new(cfg!(any(windows, target_os = "macos"))))
    }
}

impl Residency {
    pub fn available(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }

    fn set(&self, available: bool) {
        self.0.store(available, Ordering::SeqCst);
    }
}

pub fn start<R: Runtime>(app: &AppHandle<R>) {
    #[cfg(all(unix, not(target_os = "macos")))]
    app.state::<Residency>().set(detect());

    // トレイを作れない環境では戻す手段が無いため、`✕` を終了の意味に戻す。
    if let Err(e) = install(app) {
        eprintln!("[marxdown] トレイアイコンを作れなかった: {e}");
        app.state::<Residency>().set(cfg!(target_os = "macos"));
    }
}

/// macOS では Dock が戻す手段になるため作らない（ADR-0028 §3.4）。
fn install<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    if cfg!(target_os = "macos") {
        return Ok(());
    }
    if !app.state::<Residency>().available() {
        return Ok(());
    }
    if app.tray_by_id(TRAY_ID).is_some() {
        return Ok(());
    }

    let tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Marxdown")
        .menu(&build_menu(app)?)
        // NOTE: false にしないと、左クリックでもメニューが表示される。
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            else {
                return;
            };
            crate::close::restore(tray.app_handle());
        })
        .on_menu_event(on_menu_event)
        .build(app)?;

    if let Some(icon) = app.default_window_icon().cloned() {
        let _ = tray.set_icon(Some(icon));
    }
    Ok(())
}

/// NOTE: GNOME は、拡張機能を入れないとトレイを表示しない。
#[cfg(all(unix, not(target_os = "macos")))]
pub fn detect() -> bool {
    let Ok(connection) = zbus::blocking::Connection::session() else {
        return false;
    };
    let Ok(bus) = zbus::blocking::fdo::DBusProxy::new(&connection) else {
        return false;
    };
    let Ok(name) = zbus::names::BusName::try_from("org.kde.StatusNotifierWatcher") else {
        return false;
    };
    bus.name_has_owner(name).unwrap_or(false)
}

/// メニューを開くときのフックが無いため、ストアを更新した側から呼ぶ。
pub fn refresh<R: Runtime>(app: &AppHandle<R>) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    if let Ok(menu) = build_menu(app) {
        let _ = tray.set_menu(Some(menu));
    }
}

fn build_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let open = MenuItem::with_id(
        app,
        ID_OPEN,
        crate::i18n::text().tray_open,
        true,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(
        app,
        ID_QUIT,
        crate::i18n::text().tray_quit,
        true,
        None::<&str>,
    )?;

    let recent = app.state::<Store>().read(|s| s.recent.clone());

    let menu = Menu::new(app)?;
    menu.append(&open)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;

    if !recent.is_empty() {
        let sub = Submenu::new(app, crate::i18n::text().tray_recent, true)?;
        for entry in recent.iter().take(TRAY_RECENT_SHOWN) {
            let label = std::path::Path::new(&entry.path)
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| entry.path.clone());
            let id = format!("{PREFIX_RECENT}{}", entry.path);
            sub.append(&MenuItem::with_id(app, id, label, true, None::<&str>)?)?;
        }
        menu.append(&sub)?;
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }

    menu.append(&quit)?;
    Ok(menu)
}

fn on_menu_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    let id = event.id().as_ref();

    if id == ID_QUIT {
        crate::close::request_quit(app);
        return;
    }

    if id == ID_OPEN {
        crate::close::restore(app);
        let _ = app.emit_to(crate::windows::target(app).as_str(), EVENT_TRAY_OPEN, ());
        return;
    }

    if let Some(path) = id.strip_prefix(PREFIX_RECENT) {
        crate::close::restore(app);
        crate::launch::forward_open(app, vec![path.to_string()]);
    }
}
