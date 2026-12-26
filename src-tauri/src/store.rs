//! 破棄してよいキャッシュであり、読めなければ既定値に戻す。
//! ウィンドウの位置は生成前に要るため、プラグインを使わない。

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::document::atomic;
use crate::fsops::Moved;

pub const STORE_VERSION: u32 = 1;

pub const RECENT_LIMIT: usize = 20;

pub const SESSION_LIMIT: usize = 20;

pub const ZOOM_MIN: f64 = 0.5;
pub const ZOOM_MAX: f64 = 3.0;
pub const ZOOM_DEFAULT: f64 = 1.0;

pub const PANE_WIDTH_DEFAULT: f64 = 240.0;
pub const PANE_WIDTH_MIN: f64 = 180.0;
pub const PANE_WIDTH_MAX: f64 = 640.0;

pub const SPLIT_DEFAULT: f64 = 0.5;
pub const SPLIT_MIN: f64 = 0.2;
pub const SPLIT_MAX: f64 = 0.8;

const FILE_NAME: &str = "state.json";

/// NOTE: `#[serde(default)]` は 0.0 を設定し、片側の領域が失われる。
fn default_split() -> f64 {
    SPLIT_DEFAULT
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub path: String,
    pub opened_at_ms: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub maximized: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct PaneState {
    pub open: bool,
    pub width: f64,
}

impl Default for PaneState {
    fn default() -> Self {
        Self {
            open: false,
            width: PANE_WIDTH_DEFAULT,
        }
    }
}

impl PaneState {
    fn sanitized(mut self) -> Self {
        if !self.width.is_finite() {
            self.width = PANE_WIDTH_DEFAULT;
        }
        self.width = self.width.clamp(PANE_WIDTH_MIN, PANE_WIDTH_MAX);
        self
    }
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Panes {
    #[serde(default)]
    pub left: PaneState,
    #[serde(default)]
    pub right: PaneState,
}

impl Panes {
    pub fn sanitized(self) -> Self {
        Self {
            left: self.left.sanitized(),
            right: self.right.sanitized(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub paths: Vec<String>,
    pub active: usize,
}

impl Session {
    pub fn sanitized(mut self) -> Self {
        self.paths.retain(|path| Path::new(path).is_file());
        self.paths.truncate(SESSION_LIMIT);
        if self.active >= self.paths.len() {
            self.active = 0;
        }
        self
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreData {
    pub version: u32,
    pub recent: Vec<RecentEntry>,
    pub zoom: f64,
    pub window: Option<WindowState>,
    #[serde(default)]
    pub panes: Panes,
    #[serde(default = "default_split")]
    pub split: f64,
    #[serde(default)]
    pub tray_intro_shown: bool,
    #[serde(default)]
    pub session: Session,
    #[serde(default)]
    pub last_update_check: Option<u64>,
}

impl Default for StoreData {
    fn default() -> Self {
        Self {
            version: STORE_VERSION,
            recent: Vec::new(),
            zoom: ZOOM_DEFAULT,
            window: None,
            panes: Panes::default(),
            split: SPLIT_DEFAULT,
            tray_intro_shown: false,
            session: Session::default(),
            last_update_check: None,
        }
    }
}

impl StoreData {
    fn sanitized(mut self) -> Self {
        if self.version != STORE_VERSION {
            return Self::default();
        }
        self.set_zoom(self.zoom);
        self.panes = self.panes.sanitized();
        self.set_split(self.split);
        self.recent.truncate(RECENT_LIMIT);
        self.session = std::mem::take(&mut self.session).sanitized();
        if let Some(w) = self.window {
            let finite =
                w.x.is_finite() && w.y.is_finite() && w.width.is_finite() && w.height.is_finite();
            if !finite || w.width < 1.0 || w.height < 1.0 {
                self.window = None;
            }
        }
        self
    }

    pub fn push_recent(&mut self, path: String, now_ms: i64) {
        self.recent.retain(|e| !same_path(&e.path, &path));
        self.recent.insert(
            0,
            RecentEntry {
                path,
                opened_at_ms: now_ms,
            },
        );
        self.recent.truncate(RECENT_LIMIT);
    }

    pub fn remove_recent(&mut self, path: &str) {
        self.recent.retain(|e| !same_path(&e.path, path));
    }

    /// 消えたパスと、その配下を履歴から除く。
    pub fn forget_recent(&mut self, removed: &[String]) {
        self.recent.retain(|entry| {
            !removed
                .iter()
                .any(|path| crate::scope::is_within(Path::new(path), Path::new(&entry.path)))
        });
    }

    pub fn relocate_recent(&mut self, moves: &[Moved]) {
        for entry in &mut self.recent {
            if let Some(to) = moves
                .iter()
                .find_map(|m| crate::fsops::relocate(&entry.path, &m.from, &m.to))
            {
                entry.path = to;
            }
        }
    }

    pub fn set_zoom(&mut self, zoom: f64) {
        self.zoom = if zoom.is_finite() {
            zoom.clamp(ZOOM_MIN, ZOOM_MAX)
        } else {
            ZOOM_DEFAULT
        };
    }

    pub fn set_split(&mut self, split: f64) {
        self.split = if split.is_finite() {
            split.clamp(SPLIT_MIN, SPLIT_MAX)
        } else {
            SPLIT_DEFAULT
        };
    }
}

pub struct Store {
    data: Mutex<StoreData>,
    path: Option<PathBuf>,
}

impl Store {
    pub fn new(data: StoreData, path: Option<PathBuf>) -> Self {
        Self {
            data: Mutex::new(data),
            path,
        }
    }

    pub fn read<T>(&self, f: impl FnOnce(&StoreData) -> T) -> T {
        f(&self.data.lock().unwrap())
    }

    pub fn snapshot(&self) -> StoreData {
        self.read(StoreData::clone)
    }

    /// ロックを保持したままファイル I/O をしない。
    pub fn update<T>(&self, f: impl FnOnce(&mut StoreData) -> T) -> T {
        let (result, snapshot) = {
            let mut data = self.data.lock().unwrap();
            let result = f(&mut data);
            (result, data.clone())
        };
        save(self.path.as_deref(), &snapshot);
        result
    }
}

fn same_path(a: &str, b: &str) -> bool {
    if cfg!(windows) {
        a.eq_ignore_ascii_case(b)
    } else {
        a == b
    }
}

/// `tauri::Manager::path()` は AppHandle の構築後にしか使えないため、Tauri の `app_config_dir` と同じ規則で決める。
pub fn store_path(identifier: &str) -> Option<PathBuf> {
    Some(config_dir(identifier)?.join(FILE_NAME))
}

pub fn config_dir(identifier: &str) -> Option<PathBuf> {
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA").map(PathBuf::from);

    #[cfg(target_os = "macos")]
    let base = std::env::var_os("HOME")
        .map(PathBuf::from)
        .map(|h| h.join("Library").join("Application Support"));

    #[cfg(all(unix, not(target_os = "macos")))]
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| {
            std::env::var_os("HOME")
                .map(PathBuf::from)
                .map(|h| h.join(".config"))
        });

    Some(base?.join(identifier))
}

const LEGACY_IDENTIFIER: &str = "Marxdown";

/// NOTE: `%LOCALAPPDATA%` の古いフォルダーは NSIS の既定のインストール先と同じため、移さない。
pub fn migrate_legacy_dir(identifier: &str) {
    if let (Some(from), Some(to)) = (config_dir(LEGACY_IDENTIFIER), config_dir(identifier)) {
        move_dir(&from, &to);
    }
}

fn move_dir(from: &Path, to: &Path) -> bool {
    if !from.is_dir() || to.exists() {
        return false;
    }
    std::fs::rename(from, to).is_ok()
}

pub fn load(path: Option<&Path>) -> StoreData {
    let Some(path) = path else {
        return StoreData::default();
    };
    let Ok(text) = std::fs::read_to_string(path) else {
        return StoreData::default();
    };
    serde_json::from_str::<StoreData>(&text)
        .map(StoreData::sanitized)
        .unwrap_or_default()
}

pub fn save(path: Option<&Path>, data: &StoreData) {
    let Some(path) = path else { return };
    if let Some(dir) = path.parent() {
        if std::fs::create_dir_all(dir).is_err() {
            return;
        }
    }
    let Ok(json) = serde_json::to_string_pretty(data) else {
        return;
    };
    if let Err(e) = atomic::write(path, json.as_bytes()) {
        eprintln!("[marxdown] 設定の保存に失敗: {e}");
    }
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-store-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn the_legacy_dir_is_moved_with_its_contents() {
        let d = temp_dir("legacy-move");
        let from = d.join(LEGACY_IDENTIFIER);
        let to = d.join("com.antimacho612.marxdown");
        std::fs::create_dir_all(from.join("themes")).unwrap();
        std::fs::write(from.join("settings.json"), "{}").unwrap();
        std::fs::write(from.join("themes").join("mine.css"), "").unwrap();

        assert!(move_dir(&from, &to));
        assert!(!from.exists());
        assert!(to.join("settings.json").is_file());
        assert!(to.join("themes").join("mine.css").is_file());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_legacy_dir_does_not_overwrite_the_current_one() {
        let d = temp_dir("legacy-keep");
        let from = d.join(LEGACY_IDENTIFIER);
        let to = d.join("com.antimacho612.marxdown");
        std::fs::create_dir_all(&from).unwrap();
        std::fs::create_dir_all(&to).unwrap();
        std::fs::write(from.join("settings.json"), "old").unwrap();
        std::fs::write(to.join("settings.json"), "new").unwrap();

        assert!(!move_dir(&from, &to));
        assert_eq!(
            std::fs::read_to_string(to.join("settings.json")).unwrap(),
            "new"
        );
        assert!(from.join("settings.json").is_file(), "古い側も消さない");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_missing_legacy_dir_is_not_an_error() {
        let d = temp_dir("legacy-none");
        let to = d.join("com.antimacho612.marxdown");
        assert!(!move_dir(&d.join(LEGACY_IDENTIFIER), &to));
        assert!(!to.exists());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_missing_store_is_not_an_error() {
        let d = temp_dir("missing");
        let data = load(Some(&d.join("nope.json")));
        assert!(data.recent.is_empty());
        assert_eq!(data.zoom, ZOOM_DEFAULT);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_corrupt_store_falls_back_to_defaults() {
        let d = temp_dir("corrupt");
        let p = d.join(FILE_NAME);
        std::fs::write(&p, "{ not json at all").unwrap();
        let data = load(Some(&p));
        assert_eq!(data.version, STORE_VERSION);
        assert!(data.recent.is_empty());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_store_from_another_version_is_discarded() {
        let d = temp_dir("version");
        let p = d.join(FILE_NAME);
        let json =
            r#"{"version":999,"recent":[{"path":"a","openedAtMs":1}],"zoom":2.0,"window":null}"#;
        std::fs::write(&p, json).unwrap();
        let data = load(Some(&p));
        assert!(data.recent.is_empty(), "版が違うストアは読み捨てる");
        assert_eq!(data.zoom, ZOOM_DEFAULT);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn out_of_range_zoom_is_clamped() {
        let d = temp_dir("zoom");
        let p = d.join(FILE_NAME);
        std::fs::write(&p, r#"{"version":1,"recent":[],"zoom":99.0,"window":null}"#).unwrap();
        assert_eq!(load(Some(&p)).zoom, ZOOM_MAX);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn panes_start_closed_when_nothing_was_recorded() {
        let data = StoreData::default();
        assert!(!data.panes.right.open);
        assert!(!data.panes.left.open);
        assert_eq!(data.panes.right.width, PANE_WIDTH_DEFAULT);
    }

    #[test]
    fn a_store_written_before_panes_existed_is_still_readable() {
        let d = temp_dir("panes-missing");
        let p = d.join(FILE_NAME);
        let json =
            r#"{"version":1,"recent":[{"path":"a.md","openedAtMs":1}],"zoom":1.25,"window":null}"#;
        std::fs::write(&p, json).unwrap();

        let data = load(Some(&p));

        assert_eq!(data.recent.len(), 1, "履歴を捨てない");
        assert_eq!(data.zoom, 1.25);
        assert!(!data.panes.right.open);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn out_of_range_pane_widths_are_clamped() {
        let d = temp_dir("panes-width");
        let p = d.join(FILE_NAME);
        let json = r#"{"version":1,"recent":[],"zoom":1.0,"window":null,
            "panes":{"left":{"open":false,"width":10.0},"right":{"open":true,"width":99999.0}}}"#;
        std::fs::write(&p, json).unwrap();

        let panes = load(Some(&p)).panes;

        assert_eq!(panes.left.width, PANE_WIDTH_MIN);
        assert_eq!(panes.right.width, PANE_WIDTH_MAX);
        assert!(panes.right.open, "開閉は幅と独立に保つ");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn pane_widths_are_remembered_per_side() {
        let d = temp_dir("panes-roundtrip");
        let p = d.join(FILE_NAME);
        let mut data = StoreData::default();
        data.panes.left = PaneState {
            open: false,
            width: 300.0,
        };
        data.panes.right = PaneState {
            open: true,
            width: 200.0,
        };
        save(Some(&p), &data);

        let back = load(Some(&p)).panes;

        assert_eq!(back.left.width, 300.0);
        assert_eq!(back.right.width, 200.0);
        assert!(back.right.open);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_tray_intro_is_only_shown_once() {
        let d = temp_dir("tray-intro");
        let p = d.join(FILE_NAME);

        assert!(
            !StoreData::default().tray_intro_shown,
            "初回起動では、まだ説明していない"
        );

        let data = StoreData {
            tray_intro_shown: true,
            ..StoreData::default()
        };
        save(Some(&p), &data);

        assert!(load(Some(&p)).tray_intro_shown);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_store_written_before_the_tray_existed_still_loads() {
        let d = temp_dir("tray-compat");
        let p = d.join(FILE_NAME);
        std::fs::write(
            &p,
            r#"{"version":1,"recent":[{"path":"a.md","openedAtMs":1}],"zoom":1.5,"window":null}"#,
        )
        .unwrap();

        let back = load(Some(&p));

        assert_eq!(back.recent.len(), 1, "最近開いたファイルを捨てない");
        assert_eq!(back.zoom, 1.5, "倍率を捨てない");
        assert!(!back.tray_intro_shown, "無いキーは既定値になる");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_degenerate_window_state_is_dropped() {
        let d = temp_dir("window");
        let p = d.join(FILE_NAME);
        let json = r#"{"version":1,"recent":[],"zoom":1.0,"window":{"x":0,"y":0,"width":0,"height":720,"maximized":false}}"#;
        std::fs::write(&p, json).unwrap();
        assert!(load(Some(&p)).window.is_none());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn recent_entries_move_to_the_front_without_duplicating() {
        let mut data = StoreData::default();
        data.push_recent("a.md".into(), 1);
        data.push_recent("b.md".into(), 2);
        data.push_recent("a.md".into(), 3);
        assert_eq!(data.recent.len(), 2);
        assert_eq!(data.recent[0].path, "a.md");
        assert_eq!(data.recent[0].opened_at_ms, 3);
    }

    #[test]
    fn recent_entries_are_capped() {
        let mut data = StoreData::default();
        for i in 0..(RECENT_LIMIT + 10) {
            data.push_recent(format!("{i}.md"), i as i64);
        }
        assert_eq!(data.recent.len(), RECENT_LIMIT);
    }

    #[test]
    fn a_round_trip_through_the_file_preserves_values() {
        let d = temp_dir("roundtrip");
        let p = d.join(FILE_NAME);
        let mut data = StoreData::default();
        data.push_recent("C:/work/a.md".into(), 42);
        data.zoom = 1.25;
        data.window = Some(WindowState {
            x: 10.0,
            y: 20.0,
            width: 800.0,
            height: 600.0,
            maximized: false,
        });
        save(Some(&p), &data);

        let back = load(Some(&p));
        assert_eq!(back.recent[0].path, "C:/work/a.md");
        assert_eq!(back.zoom, 1.25);
        assert_eq!(back.window.map(|w| w.width), Some(800.0));
        std::fs::remove_dir_all(&d).ok();
    }

    mod session {
        use super::*;

        #[test]
        fn missing_files_are_dropped_on_load() {
            let d = temp_dir("session-missing");
            let alive = d.join("alive.md");
            std::fs::write(&alive, "# a").unwrap();

            let session = Session {
                paths: vec![
                    d.join("gone.md").display().to_string(),
                    alive.display().to_string(),
                ],
                active: 1,
            }
            .sanitized();

            assert_eq!(session.paths, vec![alive.display().to_string()]);
            assert_eq!(session.active, 0);
            std::fs::remove_dir_all(&d).ok();
        }

        #[test]
        fn the_active_index_falls_back_when_out_of_range() {
            let session = Session {
                paths: Vec::new(),
                active: 7,
            }
            .sanitized();
            assert_eq!(session.active, 0);
        }

        #[test]
        fn the_number_of_tabs_is_capped() {
            let d = temp_dir("session-cap");
            let mut paths = Vec::new();
            for i in 0..(SESSION_LIMIT + 5) {
                let path = d.join(format!("{i}.md"));
                std::fs::write(&path, "# x").unwrap();
                paths.push(path.display().to_string());
            }

            let session = Session { paths, active: 0 }.sanitized();
            assert_eq!(session.paths.len(), SESSION_LIMIT);
            std::fs::remove_dir_all(&d).ok();
        }

        #[test]
        fn an_older_store_without_a_session_still_loads() {
            let d = temp_dir("session-old");
            let path = d.join("state.json");
            std::fs::write(
                &path,
                r#"{"version":1,"recent":[],"zoom":1.0,"window":null}"#,
            )
            .unwrap();

            let data = load(Some(&path));
            assert!(data.session.paths.is_empty());
            assert_eq!(data.zoom, 1.0);
            std::fs::remove_dir_all(&d).ok();
        }
    }
}
