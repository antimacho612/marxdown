//! 保存による自己イベントは、最後に把握したファイルの状態と照合して除外する。

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{new_debouncer, DebounceEventResult, Debouncer, RecommendedCache};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::document;

pub const EVENT_FILE_CHANGED: &str = "marxdown://file-changed";
pub const EVENT_SETTINGS_CHANGED: &str = "marxdown://settings-changed";
pub const EVENT_THEMES_CHANGED: &str = "marxdown://themes-changed";
pub const EVENT_DIR_CHANGED: &str = "marxdown://dir-changed";

const DEBOUNCE: Duration = Duration::from_millis(300);

/// `None` ではクレートの既定（`DEBOUNCE` の 1/4）になるため、起動回数を減らす値にする。
const TICK: Duration = Duration::from_millis(150);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Document,
    Settings,
    Themes,
    Tree,
}

impl Role {
    fn event(self) -> &'static str {
        match self {
            Self::Document => EVENT_FILE_CHANGED,
            Self::Settings => EVENT_SETTINGS_CHANGED,
            Self::Themes => EVENT_THEMES_CHANGED,
            Self::Tree => EVENT_DIR_CHANGED,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS), ts(rename = "FileChangeKind"))]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    Modified,
    Removed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct FileChange {
    pub path: String,
    pub mtime_ms: i64,
    pub kind: ChangeKind,
}

/// 同じミリ秒の書き換えを検出できるよう、mtime 以外も比べる。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Stamp {
    mtime_ms: i64,
    size: u64,
}

fn stamp_of(path: &Path) -> Option<Stamp> {
    let meta = std::fs::metadata(path).ok()?;
    Some(Stamp {
        mtime_ms: document::mtime_ms(&meta),
        size: meta.len(),
    })
}

struct Target {
    role: Role,
    root: PathBuf,
    seen: Option<Stamp>,
    directory: bool,
    /// NOTE: 同じファイルを複数のウィンドウで開くと、1 つの対象を共有する。
    owners: HashSet<String>,
}

#[derive(Default)]
struct Registry {
    targets: HashMap<PathBuf, Target>,
    /// NOTE: 存在しないファイルは親ディレクトリを監視するため、1 つの監視元に複数の対象が対応しうる。
    roots: HashMap<PathBuf, HashSet<PathBuf>>,
}

impl Registry {
    fn decide(&mut self, path: &Path) -> Option<(Role, FileChange)> {
        let key = self.resolve(path)?;
        let target = self.targets.get_mut(&key)?;

        if target.directory {
            let reported = if target.role == Role::Tree {
                key.as_path()
            } else {
                path
            };
            let stamp = stamp_of(reported);
            return Some((
                target.role,
                FileChange {
                    path: reported.display().to_string(),
                    mtime_ms: stamp.map(|s| s.mtime_ms).unwrap_or(0),
                    kind: if stamp.is_some() {
                        ChangeKind::Modified
                    } else {
                        ChangeKind::Removed
                    },
                },
            ));
        }

        let current = stamp_of(&key);
        if current == target.seen {
            return None;
        }
        target.seen = current;

        Some((
            target.role,
            FileChange {
                path: key.display().to_string(),
                mtime_ms: current.map(|s| s.mtime_ms).unwrap_or(0),
                kind: if current.is_some() {
                    ChangeKind::Modified
                } else {
                    ChangeKind::Removed
                },
            },
        ))
    }

    fn decide_all(&mut self, path: &Path) -> Vec<(Role, FileChange)> {
        let mut decided = self.decide(path).into_iter().collect::<Vec<_>>();
        if decided.iter().any(|(role, _)| *role == Role::Tree) {
            return decided;
        }
        let tree = self
            .directory_of(path)
            .filter(|dir| self.targets.get(dir).is_some_and(|t| t.role == Role::Tree));
        if let Some(dir) = tree {
            let stamp = stamp_of(&dir);
            decided.push((
                Role::Tree,
                FileChange {
                    path: dir.display().to_string(),
                    mtime_ms: stamp.map(|s| s.mtime_ms).unwrap_or(0),
                    kind: if stamp.is_some() {
                        ChangeKind::Modified
                    } else {
                        ChangeKind::Removed
                    },
                },
            ));
        }
        decided
    }

    /// 削除されたファイルも引けるよう、`document::canonicalize` で親まで解決する。
    fn resolve(&self, path: &Path) -> Option<PathBuf> {
        if self.targets.contains_key(path) {
            return Some(path.to_path_buf());
        }
        if let Ok(canonical) = document::canonicalize(path) {
            if self.targets.contains_key(&canonical) {
                return Some(canonical);
            }
        }
        self.directory_of(path)
    }

    fn directory_of(&self, path: &Path) -> Option<PathBuf> {
        let parent = path.parent()?;
        let is_dir_target = |key: &PathBuf| self.targets.get(key).is_some_and(|t| t.directory);

        let direct = parent.to_path_buf();
        if is_dir_target(&direct) {
            return Some(direct);
        }
        let canonical = document::canonicalize(parent).ok()?;
        is_dir_target(&canonical).then_some(canonical)
    }
}

pub struct FileWatcher {
    debouncer: Mutex<Option<Debouncer<RecommendedWatcher, RecommendedCache>>>,
    registry: Arc<Mutex<Registry>>,
}

impl FileWatcher {
    pub fn start(app: AppHandle) -> Self {
        let registry: Arc<Mutex<Registry>> = Arc::default();
        let for_handler = Arc::clone(&registry);

        let debouncer = new_debouncer(DEBOUNCE, Some(TICK), move |result: DebounceEventResult| {
            let events = match result {
                Ok(events) => events,
                Err(errors) => {
                    for e in errors {
                        eprintln!("[marxdown] ファイル監視のエラー: {e}");
                    }
                    return;
                }
            };

            let mut paths = events
                .iter()
                .flat_map(|e| e.paths.clone())
                .collect::<Vec<_>>();
            paths.sort_unstable();
            paths.dedup();

            let mut emitted: Vec<(Role, FileChange)> = Vec::new();
            for path in paths {
                let decided = for_handler
                    .lock()
                    .map(|mut r| r.decide_all(&path))
                    .unwrap_or_default();
                for item in decided {
                    if emitted.contains(&item) {
                        continue;
                    }
                    let _ = app.emit(item.0.event(), &item.1);
                    emitted.push(item);
                }
            }
        })
        .ok();

        if debouncer.is_none() {
            eprintln!("[marxdown] ファイル監視を開始できなかった（自動再読み込みは行われない）");
        }

        Self {
            debouncer: Mutex::new(debouncer),
            registry,
        }
    }

    /// NOTE: `settings.json` は最初の保存まで存在しないため、親ディレクトリを監視する。
    pub fn watch(&self, path: &Path, role: Role) -> bool {
        self.watch_for(path, role, None)
    }

    fn watch_for(&self, path: &Path, role: Role, owner: Option<&str>) -> bool {
        let Ok(key) = document::canonicalize(path) else {
            return false;
        };

        let directory = key.is_dir();
        let root = if directory || key.is_file() {
            key.clone()
        } else {
            let Some(parent) = key.parent() else {
                return false;
            };
            parent.to_path_buf()
        };

        let Ok(mut debouncer) = self.debouncer.lock() else {
            return false;
        };
        let Some(debouncer) = debouncer.as_mut() else {
            return false;
        };
        let Ok(mut registry) = self.registry.lock() else {
            return false;
        };

        if let Some(target) = registry.targets.get_mut(&key) {
            if target.role == role && target.root == root {
                if let Some(owner) = owner {
                    target.owners.insert(owner.to_owned());
                }
                return true;
            }
        }

        let known_root = registry.roots.contains_key(&root);
        if !known_root && debouncer.watch(&root, RecursiveMode::NonRecursive).is_err() {
            return false;
        }

        let seen = stamp_of(&key);
        registry.targets.insert(
            key.clone(),
            Target {
                role,
                root: root.clone(),
                seen,
                directory,
                owners: owner
                    .map(|o| HashSet::from([o.to_owned()]))
                    .unwrap_or_default(),
            },
        );
        registry.roots.entry(root).or_default().insert(key);
        true
    }

    pub fn unwatch(&self, path: &Path) {
        let Ok(key) = document::canonicalize(path) else {
            return;
        };
        self.unwatch_key(&key);
    }

    pub fn release(&self, label: &str, path: &Path) {
        let Ok(key) = document::canonicalize(path) else {
            return;
        };
        self.release_key(label, &key);
    }

    fn unwatch_key(&self, key: &Path) {
        let Ok(mut debouncer) = self.debouncer.lock() else {
            return;
        };
        let Ok(mut registry) = self.registry.lock() else {
            return;
        };
        let Some(target) = registry.targets.remove(key) else {
            return;
        };

        let empty = match registry.roots.get_mut(&target.root) {
            Some(paths) => {
                paths.remove(key);
                paths.is_empty()
            }
            None => false,
        };
        if empty {
            registry.roots.remove(&target.root);
            if let Some(debouncer) = debouncer.as_mut() {
                let _ = debouncer.unwatch(&target.root);
            }
        }
    }

    pub fn watch_document(&self, label: &str, path: &Path) -> bool {
        let keep = document::canonicalize(path).ok();

        let stale = match self.registry.lock() {
            Ok(registry) => registry
                .targets
                .iter()
                .filter(|(p, t)| {
                    t.role == Role::Document
                        && t.owners.contains(label)
                        && Some(*p) != keep.as_ref()
                })
                .map(|(p, _)| p.clone())
                .collect::<Vec<_>>(),
            Err(_) => return false,
        };
        for path in stale {
            self.release_key(label, &path);
        }

        self.watch_for(path, Role::Document, Some(label))
    }

    pub fn watch_tree(&self, label: &str, dirs: &[PathBuf]) {
        let keep = dirs
            .iter()
            .filter_map(|dir| document::canonicalize(dir).ok())
            .filter(|dir| dir.is_dir())
            .collect::<Vec<_>>();

        let stale = match self.registry.lock() {
            Ok(registry) => registry
                .targets
                .iter()
                .filter(|(p, t)| {
                    t.role == Role::Tree && t.owners.contains(label) && !keep.contains(p)
                })
                .map(|(p, _)| p.clone())
                .collect::<Vec<_>>(),
            Err(_) => return,
        };
        for path in stale {
            self.release_key(label, &path);
        }
        for dir in keep {
            self.watch_for(&dir, Role::Tree, Some(label));
        }
    }

    pub fn release_window(&self, label: &str) {
        let owned = match self.registry.lock() {
            Ok(registry) => registry
                .targets
                .iter()
                .filter(|(_, t)| {
                    matches!(t.role, Role::Document | Role::Tree) && t.owners.contains(label)
                })
                .map(|(p, _)| p.clone())
                .collect::<Vec<_>>(),
            Err(_) => return,
        };
        for path in owned {
            self.release_key(label, &path);
        }
    }

    fn release_key(&self, label: &str, key: &Path) {
        let abandoned = match self.registry.lock() {
            Ok(mut registry) => match registry.targets.get_mut(key) {
                Some(target) => {
                    target.owners.remove(label);
                    target.owners.is_empty()
                }
                None => false,
            },
            Err(_) => false,
        };
        if abandoned {
            self.unwatch_key(key);
        }
    }

    pub fn note_self_write(&self, path: &Path) {
        let Ok(key) = document::canonicalize(path) else {
            return;
        };
        let Ok(mut registry) = self.registry.lock() else {
            return;
        };
        let stamp = stamp_of(&key);
        if let Some(target) = registry.targets.get_mut(&key) {
            target.seen = stamp;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// NOTE: Windows の `%TEMP%` は 8.3 形式のことがあり、正規化しないと一致しない。
    fn temp_dir(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-watch-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        dunce::canonicalize(&d).unwrap_or(d)
    }

    fn registry_with(path: &Path, role: Role) -> Registry {
        let key = document::canonicalize(path).unwrap();
        let mut registry = Registry::default();
        registry.targets.insert(
            key.clone(),
            Target {
                role,
                root: key.clone(),
                seen: stamp_of(&key),
                directory: key.is_dir(),
                owners: HashSet::new(),
            },
        );
        registry.roots.entry(key.clone()).or_default().insert(key);
        registry
    }

    #[test]
    fn an_event_without_a_real_change_is_dropped() {
        let d = temp_dir("noop");
        let p = d.join("a.md");
        std::fs::write(&p, "# a").unwrap();

        let mut registry = registry_with(&p, Role::Document);

        assert!(registry.decide(&p).is_none());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn an_external_change_is_reported_as_modified() {
        let d = temp_dir("modified");
        let p = d.join("a.md");
        std::fs::write(&p, "# a").unwrap();

        let mut registry = registry_with(&p, Role::Document);
        std::fs::write(&p, "# a\n\n外から書き換えた").unwrap();

        let (role, change) = registry.decide(&p).expect("流すべき変更");

        assert_eq!(role, Role::Document);
        assert_eq!(change.kind, ChangeKind::Modified);
        assert!(change.mtime_ms > 0);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_self_write_is_not_reported() {
        let d = temp_dir("self");
        let p = d.join("settings.json");
        std::fs::write(&p, "{}").unwrap();

        let mut registry = registry_with(&p, Role::Settings);
        std::fs::write(&p, r#"{"theme":"dark"}"#).unwrap();
        registry.targets.get_mut(&p).unwrap().seen = stamp_of(&p);

        assert!(registry.decide(&p).is_none());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_removal_is_reported_once() {
        let d = temp_dir("removed");
        let p = d.join("a.md");
        std::fs::write(&p, "# a").unwrap();

        let mut registry = registry_with(&p, Role::Document);
        std::fs::remove_file(&p).unwrap();

        let (_, change) = registry.decide(&p).expect("消えたことは伝える");
        assert_eq!(change.kind, ChangeKind::Removed);
        assert_eq!(change.mtime_ms, 0);

        assert!(registry.decide(&p).is_none(), "2 回目は流さない");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn an_event_for_an_unwatched_path_is_dropped() {
        let d = temp_dir("other");
        let watched = d.join("settings.json");
        let other = d.join("state.json");
        std::fs::write(&watched, "{}").unwrap();
        std::fs::write(&other, "{}").unwrap();

        let mut registry = registry_with(&watched, Role::Settings);

        assert!(registry.decide(&other).is_none());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_role_decides_the_event() {
        assert_eq!(Role::Document.event(), EVENT_FILE_CHANGED);
        assert_eq!(Role::Settings.event(), EVENT_SETTINGS_CHANGED);
        assert_eq!(Role::Themes.event(), EVENT_THEMES_CHANGED);
        assert_eq!(Role::Tree.event(), EVENT_DIR_CHANGED);
    }

    #[test]
    fn a_tree_is_told_its_own_path() {
        let d = temp_dir("tree");
        let mut registry = registry_with(&d, Role::Tree);
        let created = d.join("new.md");
        std::fs::write(&created, "# new").unwrap();

        let decided = registry.decide_all(&created);
        assert_eq!(decided.len(), 1);
        assert_eq!(decided[0].0, Role::Tree);
        assert_eq!(decided[0].1.path, d.display().to_string());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_document_inside_a_tree_notifies_both() {
        let d = temp_dir("tree-doc");
        let doc = d.join("open.md");
        std::fs::write(&doc, "# a").unwrap();

        let mut registry = registry_with(&d, Role::Tree);
        let key = document::canonicalize(&doc).unwrap();
        registry.targets.insert(
            key.clone(),
            Target {
                role: Role::Document,
                root: key.clone(),
                seen: stamp_of(&key),
                directory: false,
                owners: HashSet::new(),
            },
        );
        std::fs::remove_file(&doc).unwrap();

        let roles = registry
            .decide_all(&doc)
            .into_iter()
            .map(|(role, _)| role)
            .collect::<Vec<_>>();
        assert_eq!(roles, vec![Role::Document, Role::Tree]);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn two_targets_can_share_one_root() {
        let d = temp_dir("shared-root");
        let first = d.join("first.md");
        let second = d.join("second.md");

        let mut registry = Registry::default();
        for path in [&first, &second] {
            registry.targets.insert(
                path.clone(),
                Target {
                    role: Role::Document,
                    root: d.clone(),
                    seen: stamp_of(path),
                    directory: false,
                    owners: HashSet::new(),
                },
            );
            registry
                .roots
                .entry(d.clone())
                .or_default()
                .insert(path.clone());
        }

        std::fs::write(&second, "# 後から作られた").unwrap();

        let (role, change) = registry.decide(&second).expect("後から作られても拾う");
        assert_eq!(role, Role::Document);
        assert_eq!(change.kind, ChangeKind::Modified);
        assert_eq!(registry.roots[&d].len(), 2, "監視元は 1 つ、対象は 2 つ");
        std::fs::remove_dir_all(&d).ok();
    }
}
