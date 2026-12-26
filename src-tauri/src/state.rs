use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Instant;

use crate::bootstrap::Bootstrap;
use crate::cli::CliArgs;
use crate::error::{CoreError, CoreResult};
use crate::settings::{Settings, SettingsLoad};
use crate::store::{RecentEntry, StoreData};
use crate::trace::Trace;

#[derive(Debug, Clone, Default)]
pub struct ConfigPaths {
    pub store: Option<PathBuf>,
    pub settings: Option<PathBuf>,
    pub themes: Option<PathBuf>,
}

pub struct AppState {
    pub args: CliArgs,
    pub trace: Trace,
    store: Mutex<StoreData>,
    paths: ConfigPaths,
    settings: Mutex<SettingsLoad>,
    asset_roots: Mutex<Vec<PathBuf>>,
    /// NOTE: 直下の画像だけを許可し、ファイルツリーからは辿れないようにする（ADR-0006）。
    image_dirs: Mutex<Vec<PathBuf>>,
    warm: Mutex<HashMap<u64, Instant>>,
    warm_counter: AtomicU64,
    maximized: Mutex<HashMap<String, bool>>,
    /// トレイメニューからの終了はフロントを経由しないため、Rust 側にも持つ。
    dirty: Mutex<HashMap<String, bool>>,
    focused: Mutex<String>,
    window_counter: AtomicU64,
    /// 続けて届いた分が受け取りの前に上書きされないよう、ID ごとに持つ。
    transfers: Mutex<HashMap<u64, String>>,
    /// 購読の前に届いた標準入力の ID。扱いは `opened` と同じである。
    deferred_transfers: Mutex<Option<Vec<u64>>>,
    transfer_counter: AtomicU64,
    drops: Mutex<HashMap<String, Vec<PathBuf>>>,
    /// 戻す手段の無い環境でウィンドウを隠すと、見えないプロセスが残る（ADR-0028 §3.4）。
    residency: AtomicBool,
    /// フロントが購読する前に送ったイベントは失われるため、`take_deferred_opens` が呼ばれるまで溜める。
    opened: Mutex<Option<Vec<String>>>,
    asking_quit: AtomicBool,
}

impl AppState {
    pub fn new(
        args: CliArgs,
        trace: Trace,
        bootstrap: &Bootstrap,
        store: StoreData,
        settings: SettingsLoad,
        paths: ConfigPaths,
    ) -> Self {
        let mut roots = Vec::new();
        if let Some(doc) = bootstrap.document.as_ref() {
            if let Some(parent) = PathBuf::from(&doc.meta.path).parent() {
                roots.push(parent.to_path_buf());
            }
        }
        if let Some(root) = bootstrap.workspace_root.as_ref() {
            roots.push(PathBuf::from(root));
        }
        Self {
            args,
            trace,
            store: Mutex::new(store),
            paths,
            settings: Mutex::new(settings),
            asset_roots: Mutex::new(roots),
            image_dirs: Mutex::new(Vec::new()),
            warm: Mutex::new(HashMap::new()),
            warm_counter: AtomicU64::new(1),
            maximized: Mutex::new(HashMap::new()),
            dirty: Mutex::new(HashMap::new()),
            focused: Mutex::new(crate::window::MAIN_LABEL.to_owned()),
            window_counter: AtomicU64::new(1),
            transfers: Mutex::new(HashMap::new()),
            deferred_transfers: Mutex::new(Some(Vec::new())),
            transfer_counter: AtomicU64::new(1),
            drops: Mutex::new(HashMap::new()),
            residency: AtomicBool::new(cfg!(any(windows, target_os = "macos"))),
            opened: Mutex::new(Some(Vec::new())),
            asking_quit: AtomicBool::new(false),
        }
    }

    pub fn set_residency(&self, available: bool) {
        self.residency.store(available, Ordering::SeqCst);
    }

    pub fn has_residency(&self) -> bool {
        self.residency.load(Ordering::SeqCst)
    }

    pub fn defer_open(&self, paths: Vec<String>) -> Option<Vec<String>> {
        let Ok(mut opened) = self.opened.lock() else {
            return Some(paths);
        };
        match opened.as_mut() {
            Some(queue) => {
                queue.extend(paths);
                None
            }
            None => Some(paths),
        }
    }

    pub fn take_launch_opens(&self) -> Vec<String> {
        self.opened
            .lock()
            .ok()
            .and_then(|mut opened| opened.as_mut().map(std::mem::take))
            .unwrap_or_default()
    }

    pub fn finish_deferred_opens(&self) -> Vec<String> {
        self.opened
            .lock()
            .ok()
            .and_then(|mut opened| opened.take())
            .unwrap_or_default()
    }

    pub fn begin_quit_prompt(&self) -> bool {
        !self.asking_quit.swap(true, Ordering::SeqCst)
    }

    pub fn end_quit_prompt(&self) {
        self.asking_quit.store(false, Ordering::SeqCst);
    }

    pub fn stash_transfer(&self, payload: String) -> u64 {
        let id = self.transfer_counter.fetch_add(1, Ordering::Relaxed);
        if let Ok(mut transfers) = self.transfers.lock() {
            transfers.insert(id, payload);
        }
        id
    }

    pub fn take_transfer(&self, id: u64) -> Option<String> {
        self.transfers.lock().ok()?.remove(&id)
    }

    /// フロントの購読が済んでいれば、溜めずに `id` を返す。
    pub fn defer_transfer(&self, id: u64) -> Option<u64> {
        let Ok(mut deferred) = self.deferred_transfers.lock() else {
            return Some(id);
        };
        match deferred.as_mut() {
            Some(queue) => {
                queue.push(id);
                None
            }
            None => Some(id),
        }
    }

    pub fn finish_deferred_transfers(&self) -> Vec<u64> {
        self.deferred_transfers
            .lock()
            .ok()
            .and_then(|mut deferred| deferred.take())
            .unwrap_or_default()
    }

    /// ロックを保持したままファイル I/O をしない。
    pub fn update_store<T>(&self, f: impl FnOnce(&mut StoreData) -> T) -> T {
        let (result, snapshot) = {
            let Ok(mut store) = self.store.lock() else {
                return f(&mut StoreData::default());
            };
            let result = f(&mut store);
            (result, store.clone())
        };
        crate::store::save(self.paths.store.as_deref(), &snapshot);
        result
    }

    pub fn store_snapshot(&self) -> StoreData {
        self.store.lock().map(|s| s.clone()).unwrap_or_default()
    }

    pub fn settings_snapshot(&self) -> SettingsLoad {
        self.settings.lock().map(|s| s.clone()).unwrap_or_default()
    }

    pub fn recent(&self) -> Vec<RecentEntry> {
        self.store
            .lock()
            .map(|s| s.recent.clone())
            .unwrap_or_default()
    }

    /// 編集中の壊れた状態を反映しないよう、読めないときは前の値を保つ。
    pub fn reload_settings(&self) -> SettingsLoad {
        let fresh = crate::settings::load(self.paths.settings.as_deref());

        let Ok(mut current) = self.settings.lock() else {
            return fresh;
        };
        if fresh.broken.is_some() {
            current.broken = fresh.broken;
        } else {
            *current = fresh;
        }
        current.clone()
    }

    pub fn patch_settings(
        &self,
        patch: serde_json::Map<String, serde_json::Value>,
    ) -> CoreResult<Settings> {
        let Some(path) = self.paths.settings.as_deref() else {
            return Err(CoreError::Io("設定の保存先が決まらない".into()));
        };

        // 起動後に利用者が編集して壊している可能性があるため、書く前に読み直す。
        let latest = self.reload_settings();
        if let Some(problem) = latest.broken {
            return Err(CoreError::SettingsBroken(problem.message));
        }

        let next = latest.values.patched(patch);
        crate::settings::save(path, &next)?;

        if let Ok(mut current) = self.settings.lock() {
            current.values = next.clone();
            current.broken = None;
        }
        Ok(next)
    }

    pub fn closes_to_tray(&self) -> bool {
        self.has_residency()
            && self
                .settings
                .lock()
                .map(|s| s.values.window_close_to_tray)
                .unwrap_or(true)
    }

    pub fn auto_checks_updates(&self) -> bool {
        self.settings
            .lock()
            .map(|s| s.values.update_auto_check)
            .unwrap_or(false)
    }

    pub fn last_update_check(&self) -> Option<u64> {
        self.store.lock().ok().and_then(|s| s.last_update_check)
    }

    pub fn mark_update_checked(&self, at: u64) {
        self.update_store(|s| s.last_update_check = Some(at));
    }

    pub fn exclude_patterns(&self) -> Vec<String> {
        self.settings
            .lock()
            .map(|s| s.values.explorer_exclude.clone())
            .unwrap_or_default()
    }

    pub fn tray_intro_shown(&self) -> bool {
        self.store
            .lock()
            .map(|s| s.tray_intro_shown)
            .unwrap_or(true) // 読めない場合は表示済みとして扱う。二重に表示するより害が小さい
    }

    pub fn mark_tray_intro_shown(&self) {
        self.update_store(|s| s.tray_intro_shown = true);
    }

    pub fn settings_path(&self) -> Option<&std::path::Path> {
        self.paths.settings.as_deref()
    }

    pub fn themes_dir(&self) -> Option<&std::path::Path> {
        self.paths.themes.as_deref()
    }

    pub fn begin_warm(&self) -> u64 {
        let id = self.warm_counter.fetch_add(1, Ordering::Relaxed);
        if let Ok(mut w) = self.warm.lock() {
            w.insert(id, Instant::now());
        }
        id
    }

    pub fn end_warm(&self, id: u64) -> Option<f64> {
        let started = self.warm.lock().ok()?.remove(&id)?;
        Some(started.elapsed().as_secs_f64() * 1000.0)
    }

    pub fn note_maximized(&self, label: &str, now: bool) -> bool {
        let Ok(mut map) = self.maximized.lock() else {
            return true;
        };
        map.insert(label.to_owned(), now) != Some(now)
    }

    pub fn set_dirty(&self, label: &str, dirty: bool) {
        if let Ok(mut map) = self.dirty.lock() {
            map.insert(label.to_owned(), dirty);
        }
    }

    pub fn is_window_dirty(&self, label: &str) -> bool {
        self.dirty
            .lock()
            .map(|m| m.get(label).copied().unwrap_or(false))
            .unwrap_or(false)
    }

    pub fn is_dirty(&self) -> bool {
        self.dirty
            .lock()
            .map(|m| m.values().any(|d| *d))
            .unwrap_or(false)
    }

    pub fn dirty_labels(&self) -> Vec<String> {
        self.dirty
            .lock()
            .map(|m| {
                m.iter()
                    .filter(|(_, dirty)| **dirty)
                    .map(|(label, _)| label.clone())
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn forget_window(&self, label: &str) {
        if let Ok(mut map) = self.dirty.lock() {
            map.remove(label);
        }
        if let Ok(mut map) = self.maximized.lock() {
            map.remove(label);
        }
        if let Ok(mut map) = self.drops.lock() {
            map.remove(label);
        }
    }

    pub fn note_drop(&self, label: &str, paths: Vec<PathBuf>) {
        if let Ok(mut map) = self.drops.lock() {
            map.insert(label.to_owned(), paths);
        }
    }

    pub fn dropped(&self, label: &str, requested: &[String]) -> CoreResult<Vec<PathBuf>> {
        let map = self
            .drops
            .lock()
            .map_err(|_| CoreError::Io("ドロップの記録を読めない".into()))?;
        let known = map.get(label).map(Vec::as_slice).unwrap_or_default();
        requested
            .iter()
            .map(|path| {
                known
                    .iter()
                    .find(|k| k.as_os_str() == std::ffi::OsStr::new(path))
                    .cloned()
                    .ok_or_else(|| CoreError::OutOfScope(path.clone()))
            })
            .collect()
    }

    pub fn forget_recent(&self, removed: &[String]) -> Vec<RecentEntry> {
        self.update_store(|s| {
            s.recent.retain(|entry| {
                !removed.iter().any(|path| {
                    crate::scope::is_within(
                        std::path::Path::new(path),
                        std::path::Path::new(&entry.path),
                    )
                })
            });
            s.recent.clone()
        })
    }

    pub fn relocate_recent(&self, moves: &[crate::fsops::Moved]) -> Vec<RecentEntry> {
        self.update_store(|s| {
            for entry in &mut s.recent {
                if let Some(to) = moves
                    .iter()
                    .find_map(|m| crate::fsops::relocate(&entry.path, &m.from, &m.to))
                {
                    entry.path = to;
                }
            }
            s.recent.clone()
        })
    }

    pub fn note_focused(&self, label: &str) {
        if let Ok(mut current) = self.focused.lock() {
            *current = label.to_owned();
        }
    }

    pub fn focused_label(&self) -> String {
        self.focused
            .lock()
            .map(|l| l.clone())
            .unwrap_or_else(|_| crate::window::MAIN_LABEL.to_owned())
    }

    /// NOTE: `capabilities/default.json` が許可する形（`main-*`）でなければ、IPC が通らない。
    pub fn next_window_label(&self) -> String {
        let n = self.window_counter.fetch_add(1, Ordering::Relaxed) + 1;
        format!("{}-{n}", crate::window::MAIN_LABEL)
    }

    pub fn allow_asset_root(&self, dir: PathBuf) {
        if let Ok(mut roots) = self.asset_roots.lock() {
            if !roots.contains(&dir) {
                roots.push(dir);
            }
        }
    }

    pub fn allow_image_dir(&self, dir: PathBuf) {
        if let Ok(mut dirs) = self.image_dirs.lock() {
            if !dirs.contains(&dir) {
                dirs.push(dir);
            }
        }
    }

    pub fn image_dirs(&self) -> Vec<PathBuf> {
        self.image_dirs
            .lock()
            .map(|d| d.clone())
            .unwrap_or_default()
    }

    pub fn asset_roots(&self) -> Vec<PathBuf> {
        self.asset_roots
            .lock()
            .map(|r| r.clone())
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::ErrorKind;

    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-state-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn state_with_settings(path: &std::path::Path) -> AppState {
        let trace = Trace::start(Instant::now());
        let loaded = crate::settings::load(Some(path));
        let bootstrap = crate::bootstrap::build(
            &CliArgs::default(),
            &trace,
            &StoreData::default(),
            &loaded,
            None,
        );
        AppState::new(
            CliArgs::default(),
            trace,
            &bootstrap,
            StoreData::default(),
            loaded,
            ConfigPaths {
                settings: Some(path.to_path_buf()),
                ..ConfigPaths::default()
            },
        )
    }

    #[test]
    fn opens_are_deferred_until_taken_and_then_forwarded() {
        let d = temp_dir("opened");
        let state = state_with_settings(&d.join("settings.json"));

        assert!(state.defer_open(vec!["a.md".into()]).is_none());
        assert_eq!(state.take_launch_opens(), vec!["a.md".to_owned()]);

        assert!(state.defer_open(vec!["b.md".into()]).is_none());
        assert_eq!(state.finish_deferred_opens(), vec!["b.md".to_owned()]);

        assert_eq!(
            state.defer_open(vec!["c.md".into()]),
            Some(vec!["c.md".to_owned()]),
            "ready の後は預からずに返す"
        );
        assert!(state.finish_deferred_opens().is_empty());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn only_one_quit_prompt_is_shown_at_a_time() {
        let d = temp_dir("quit-prompt");
        let state = state_with_settings(&d.join("settings.json"));

        assert!(state.begin_quit_prompt());
        assert!(!state.begin_quit_prompt());
        state.end_quit_prompt();
        assert!(state.begin_quit_prompt());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn closing_to_tray_needs_a_way_back() {
        let d = temp_dir("residency");
        let state = state_with_settings(&d.join("settings.json"));

        state.set_residency(true);
        assert!(state.closes_to_tray(), "既定の設定は格納する");
        state.set_residency(false);
        assert!(!state.closes_to_tray());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn writing_is_refused_while_the_settings_file_is_broken() {
        let d = temp_dir("refuse");
        let p = d.join("settings.json");
        let body = "{ \"theme\": \"dark\" 直している途中";
        std::fs::write(&p, body).unwrap();

        let state = state_with_settings(&p);
        let patch =
            serde_json::Map::from_iter([("theme".to_string(), serde_json::Value::from("light"))]);

        let err = state.patch_settings(patch).expect_err("拒否されるべき");

        assert_eq!(err.kind(), ErrorKind::SettingsBroken);
        assert_eq!(
            std::fs::read_to_string(&p).unwrap(),
            body,
            "拒否したのだからファイルは 1 バイトも変わらない"
        );
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn writing_succeeds_once_the_file_is_readable() {
        let d = temp_dir("write");
        let p = d.join("settings.json");
        std::fs::write(&p, r#"{"my.experiment":1}"#).unwrap();

        let state = state_with_settings(&p);
        let patch =
            serde_json::Map::from_iter([("theme".to_string(), serde_json::Value::from("dark"))]);

        let next = state.patch_settings(patch).unwrap();

        assert_eq!(next.theme, crate::settings::Theme::Dark);
        assert_eq!(
            state.reload_settings().values.extra.len(),
            1,
            "未知のキーが残る"
        );
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_reload_of_a_broken_file_keeps_the_last_readable_values() {
        let d = temp_dir("reload");
        let p = d.join("settings.json");
        std::fs::write(&p, r#"{"theme":"dark"}"#).unwrap();

        let state = state_with_settings(&p);
        std::fs::write(&p, r#"{"theme": "#).unwrap();

        let reloaded = state.reload_settings();

        assert_eq!(reloaded.values.theme, crate::settings::Theme::Dark);
        assert!(reloaded.broken.is_some());
        std::fs::remove_dir_all(&d).ok();
    }

    fn bare_state() -> AppState {
        let trace = Trace::start(Instant::now());
        let loaded = SettingsLoad::default();
        let bootstrap = crate::bootstrap::build(
            &CliArgs::default(),
            &trace,
            &StoreData::default(),
            &loaded,
            None,
        );
        AppState::new(
            CliArgs::default(),
            trace,
            &bootstrap,
            StoreData::default(),
            loaded,
            ConfigPaths::default(),
        )
    }

    #[test]
    fn dirty_is_tracked_per_window() {
        let state = bare_state();

        state.set_dirty("main", true);

        assert!(
            state.is_dirty(),
            "どれか 1 つでもダーティなら終了時に確認する"
        );
        assert!(state.is_window_dirty("main"));
        assert!(
            !state.is_window_dirty("main-2"),
            "別のウィンドウの未保存は、こちらを閉じる判断に影響しない"
        );
        assert_eq!(state.dirty_labels(), vec!["main".to_string()]);
    }

    #[test]
    fn a_closed_window_stops_blocking_quit() {
        let state = bare_state();
        state.set_dirty("main-2", true);

        state.forget_window("main-2");

        assert!(!state.is_dirty());
        assert!(state.dirty_labels().is_empty());
    }

    #[test]
    fn the_maximize_notice_is_decided_per_window() {
        let state = bare_state();

        assert!(state.note_maximized("main", true), "初回は変化として扱う");
        assert!(!state.note_maximized("main", true), "同じ値なら通知しない");
        assert!(
            state.note_maximized("main-2", true),
            "別のウィンドウの初回は、こちらの値に影響されない"
        );
    }

    #[test]
    fn a_transfer_can_only_be_taken_once() {
        let state = bare_state();
        let id = state.stash_transfer("{\"text\":\"hello\"}".to_owned());

        assert_eq!(
            state.take_transfer(id).as_deref(),
            Some("{\"text\":\"hello\"}")
        );
        assert_eq!(state.take_transfer(id), None, "2 回目は空");
    }

    #[test]
    fn transfers_waiting_at_the_same_time_are_all_kept() {
        let state = bare_state();
        let first = state.stash_transfer("最初".to_owned());
        let second = state.stash_transfer("次".to_owned());

        assert_eq!(state.take_transfer(second).as_deref(), Some("次"));
        assert_eq!(state.take_transfer(first).as_deref(), Some("最初"));
    }

    #[test]
    fn transfers_are_deferred_until_taken_and_then_forwarded() {
        let state = bare_state();

        assert_eq!(state.defer_transfer(1), None);
        assert_eq!(state.defer_transfer(2), None);
        assert_eq!(state.finish_deferred_transfers(), vec![1, 2]);

        assert_eq!(state.defer_transfer(3), Some(3));
        assert!(state.finish_deferred_transfers().is_empty());
    }

    #[test]
    fn additional_windows_get_capability_matching_labels() {
        let state = bare_state();

        assert_eq!(state.next_window_label(), "main-2");
        assert_eq!(
            state.next_window_label(),
            "main-3",
            "閉じても番号は戻さない"
        );
    }
}
