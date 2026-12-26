//! WebView の初期化と並行してファイルを読み、IPC 往復ではなく初期化スクリプトで渡す（ADR-0010）。

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::cli::{CliArgs, ViewMode};
use crate::document::{self, DocumentMeta, INLINE_CONTENT_LIMIT};
use crate::error::{CoreResult, ErrorKind};
use crate::settings::{Settings, SettingsLoad, SettingsProblem};
use crate::store::{Panes, RecentEntry, StoreData};
use crate::themes::UserTheme;

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub version: u32,
    pub platform: Platform,
    pub role: WindowRole,
    /// 初期化スクリプトに大きな本文を載せないため、ID だけを渡す（ADR-0016 §3.4）。
    pub transfer: Option<u64>,
    pub document: Option<BootstrapDocument>,
    pub document_error: Option<BootstrapError>,
    pub mode: Option<ViewMode>,
    pub bench_input: bool,
    pub trace: Option<TraceConfig>,
    pub pending_paths: Vec<String>,
    pub workspace_root: Option<String>,
    pub unknown_args: Vec<String>,
    pub session: Vec<String>,
    pub session_active: usize,
    pub recent: Vec<RecentEntry>,
    pub zoom: f64,
    pub panes: Panes,
    pub split: f64,
    pub settings: Settings,
    pub settings_error: Option<SettingsProblem>,
    /// 初回フレームに間に合わせるため、選択中の 1 枚だけを載せる。
    pub preview_theme: Option<UserTheme>,
}

impl Bootstrap {
    /// NOTE: 初期ドキュメントは `read_document` を経由しないため、ここで得た範囲を許可しないと相対パスの画像が 403 になる。
    pub fn readable_dirs(&self) -> Vec<PathBuf> {
        let beside_document = self
            .document
            .as_ref()
            .and_then(|d| Path::new(&d.meta.path).parent());
        let root = self.workspace_root.as_ref().map(Path::new);
        beside_document
            .into_iter()
            .chain(root)
            .map(Path::to_path_buf)
            .collect()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS), ts(rename = "OsPlatform"))]
#[serde(rename_all = "camelCase")]
pub enum Platform {
    Windows,
    Macos,
    Linux,
}

impl Platform {
    pub const CURRENT: Self = if cfg!(windows) {
        Self::Windows
    } else if cfg!(target_os = "macos") {
        Self::Macos
    } else {
        Self::Linux
    };
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum WindowRole {
    Main,
    Satellite,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct BootstrapDocument {
    #[serde(flatten)]
    pub meta: DocumentMeta,
    /// 256KB を超えるファイルには無い。
    pub content: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct BootstrapError {
    pub path: String,
    pub kind: ErrorKind,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct TraceConfig {
    pub enabled: bool,
    /// フロントが `performance.timeOrigin` を T0 起点に変換するための基準。
    pub t0_epoch_ms: f64,
}

pub fn build(
    args: &CliArgs,
    trace: &crate::trace::Trace,
    store: &StoreData,
    settings: &SettingsLoad,
    preview_theme: Option<UserTheme>,
) -> Bootstrap {
    let mut document = None;
    let mut document_error = None;

    let workspace_root = args
        .paths
        .iter()
        .find(|path| path.is_dir())
        .map(|path| path.display().to_string());

    if let Some(first) = args.paths.iter().find(|path| !path.is_dir()) {
        match read_first(first, trace) {
            Ok(doc) => document = Some(doc),
            Err(e) => {
                document_error = Some(BootstrapError {
                    path: first.display().to_string(),
                    kind: e.kind(),
                    message: e.to_string(),
                });
            }
        }
    }

    let mut session = Vec::new();
    let mut session_active = 0;
    if args.paths.is_empty() && args.stdin_file.is_none() && !store.session.paths.is_empty() {
        let restored = store.session.clone().sanitized();
        if let Some(path) = restored.paths.get(restored.active) {
            if let Ok(doc) = read_first(Path::new(path), trace) {
                document = Some(doc);
                session_active = restored.active;
                session = restored.paths;
            }
        }
    }

    Bootstrap {
        version: 1,
        platform: Platform::CURRENT,
        role: WindowRole::Main,
        transfer: None,
        document,
        document_error,
        mode: args.mode,
        bench_input: args.bench_input.is_some(),
        trace: Some(TraceConfig {
            enabled: trace.enabled(),
            t0_epoch_ms: trace.t0_epoch_ms(),
        }),
        pending_paths: args
            .paths
            .iter()
            .filter(|path| !path.is_dir())
            .skip(1)
            .map(|p| p.display().to_string())
            .collect(),
        workspace_root,
        unknown_args: args.unknown.clone(),
        session,
        session_active,
        recent: store.recent.clone(),
        zoom: store.zoom,
        panes: store.panes,
        split: store.split,
        settings: settings.values.clone(),
        settings_error: settings.broken.clone(),
        preview_theme,
    }
}

fn read_first(path: &Path, trace: &crate::trace::Trace) -> CoreResult<BootstrapDocument> {
    let payload = document::read(path, None)?;
    let inline = payload.meta.size <= INLINE_CONTENT_LIMIT;
    trace.set_document(crate::trace::TraceDocument {
        path: payload.meta.path.clone(),
        size: payload.meta.size,
        inlined: inline,
    });
    Ok(BootstrapDocument {
        content: inline.then_some(payload.content),
        meta: payload.meta,
    })
}

/// NOTE: CSP は `script-src 'self'` だが、`initialization_script` は WebView のフックとして注入されるため対象外である。
pub fn to_init_script(bootstrap: &Bootstrap) -> String {
    let json = serde_json::to_string(bootstrap).unwrap_or_else(|_| "null".to_string());

    format!(
        "globalThis.__MARXDOWN_BOOTSTRAP__ = Object.freeze({json});\
         globalThis.__MARXDOWN_T4__ = performance.now();"
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    fn args_with(path: std::path::PathBuf) -> CliArgs {
        CliArgs {
            paths: vec![path],
            ..Default::default()
        }
    }

    fn temp_dir(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("marxdown-boot-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn small_files_are_inlined() {
        let dir = temp_dir("small");
        let p = dir.join("a.md");
        std::fs::write(&p, "# hello\n").unwrap();
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &args_with(p),
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            None,
        );
        let doc = b.document.expect("document");
        assert_eq!(doc.content.as_deref(), Some("# hello\n"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn large_files_carry_metadata_only() {
        let dir = temp_dir("large");
        let p = dir.join("big.md");
        std::fs::write(&p, "x".repeat((INLINE_CONTENT_LIMIT + 1) as usize)).unwrap();
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &args_with(p),
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            None,
        );
        let doc = b.document.expect("document");
        assert!(doc.content.is_none(), "256KB 超は埋め込まない");
        assert!(doc.meta.size > INLINE_CONTENT_LIMIT);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn a_missing_file_becomes_an_error_not_a_panic() {
        let dir = temp_dir("missing");
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &args_with(dir.join("nope.md")),
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            None,
        );
        assert!(b.document.is_none());
        assert_eq!(b.document_error.map(|e| e.kind), Some(ErrorKind::NotFound));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn extra_paths_are_kept_as_pending() {
        let dir = temp_dir("pending");
        let a = dir.join("a.md");
        std::fs::write(&a, "a").unwrap();
        let args = CliArgs {
            paths: vec![a, dir.join("b.md"), dir.join("c.md")],
            ..Default::default()
        };
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &args,
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            None,
        );
        assert_eq!(b.pending_paths.len(), 2);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn the_script_carries_the_document_inline() {
        let dir = temp_dir("inline");
        let p = dir.join("a.md");
        std::fs::write(
            &p,
            "# secret-marker
",
        )
        .unwrap();
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &args_with(p),
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            None,
        );

        assert!(to_init_script(&b).contains("secret-marker"));

        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn the_script_carries_the_whole_settings() {
        let trace = crate::trace::Trace::start(Instant::now());
        let settings = SettingsLoad {
            values: crate::settings::Settings {
                theme: crate::settings::Theme::Dark,
                ..Default::default()
            },
            broken: None,
        };
        let b = build(
            &CliArgs::default(),
            &trace,
            &StoreData::default(),
            &settings,
            None,
        );

        let script = to_init_script(&b);
        assert!(script.contains(r#""theme":"dark""#), "{script}");
        assert!(script.contains(r#""preview.maxWidth""#), "{script}");
        assert!(script.contains(r#""window.closeToTray":true"#), "{script}");
    }

    #[test]
    fn a_broken_settings_file_is_reported_through_the_bootstrap() {
        let trace = crate::trace::Trace::start(Instant::now());
        let dir = temp_dir("broken-settings");
        let p = dir.join("settings.json");
        std::fs::write(&p, "{ 途中まで").unwrap();

        let b = build(
            &CliArgs::default(),
            &trace,
            &StoreData::default(),
            &crate::settings::load(Some(&p)),
            None,
        );

        assert!(b.settings_error.is_some());
        assert_eq!(b.settings, crate::settings::Settings::default());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn the_script_carries_the_selected_preview_theme() {
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &CliArgs::default(),
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            Some(UserTheme {
                id: "mine".into(),
                declarations: "--mx-color-bg: #101010;".into(),
            }),
        );

        let script = to_init_script(&b);
        assert!(script.contains("--mx-color-bg: #101010;"), "{script}");
    }

    #[test]
    fn the_script_carries_the_pane_state() {
        let trace = crate::trace::Trace::start(Instant::now());
        let store = StoreData {
            panes: crate::store::Panes {
                right: crate::store::PaneState {
                    open: true,
                    width: 320.0,
                },
                ..Default::default()
            },
            ..Default::default()
        };

        let b = build(
            &CliArgs::default(),
            &trace,
            &store,
            &SettingsLoad::default(),
            None,
        );

        let script = to_init_script(&b);
        assert!(script.contains(r#""panes":{"#), "{script}");
        assert!(
            script.contains(r#""right":{"open":true,"width":320.0}"#),
            "{script}"
        );
    }

    #[test]
    fn the_script_is_valid_javascript_shaped_output() {
        let trace = crate::trace::Trace::start(Instant::now());
        let b = build(
            &CliArgs::default(),
            &trace,
            &StoreData::default(),
            &SettingsLoad::default(),
            None,
        );
        let script = to_init_script(&b);
        assert!(script.starts_with("globalThis.__MARXDOWN_BOOTSTRAP__ = Object.freeze({"));
        assert!(script.contains("__MARXDOWN_T4__"));
    }

    mod session {
        use super::*;

        fn store_with(dir: &std::path::Path, names: &[&str], active: usize) -> StoreData {
            let paths = names
                .iter()
                .map(|name| {
                    let path = dir.join(name);
                    std::fs::write(
                        &path,
                        format!(
                            "# {name}
"
                        ),
                    )
                    .unwrap();
                    path.display().to_string()
                })
                .collect();
            StoreData {
                session: crate::store::Session { paths, active },
                ..Default::default()
            }
        }

        fn build_with(args: CliArgs, store: &StoreData) -> Bootstrap {
            let trace = crate::trace::Trace::start(Instant::now());
            build(&args, &trace, store, &SettingsLoad::default(), None)
        }

        #[test]
        fn without_arguments_the_active_tab_is_read_and_the_order_is_carried() {
            let dir = temp_dir("session-restore");
            let store = store_with(&dir, &["a.md", "b.md", "c.md"], 1);

            let b = build_with(CliArgs::default(), &store);

            assert_eq!(
                b.document.expect("document").content.as_deref(),
                Some(
                    "# b.md
"
                )
            );
            assert_eq!(b.session.len(), 3);
            assert_eq!(b.session_active, 1);
            std::fs::remove_dir_all(&dir).ok();
        }

        #[test]
        fn an_argument_suppresses_the_restore() {
            let dir = temp_dir("session-arg");
            let store = store_with(&dir, &["a.md", "b.md"], 0);
            let opened = dir.join("opened.md");
            std::fs::write(
                &opened,
                "# opened
",
            )
            .unwrap();

            let b = build_with(args_with(opened), &store);

            assert_eq!(
                b.document.expect("document").content.as_deref(),
                Some(
                    "# opened
"
                )
            );
            assert!(b.session.is_empty(), "引数があるときは前回のタブを混ぜない");
            std::fs::remove_dir_all(&dir).ok();
        }

        #[test]
        fn a_directory_argument_also_suppresses_the_restore() {
            let dir = temp_dir("session-dir");
            let store = store_with(&dir, &["a.md"], 0);

            let b = build_with(args_with(dir.clone()), &store);

            assert!(b.session.is_empty());
            assert_eq!(b.workspace_root, Some(dir.display().to_string()));
            std::fs::remove_dir_all(&dir).ok();
        }

        #[test]
        fn a_missing_active_file_gives_up_the_restore() {
            let dir = temp_dir("session-gone");
            let store = StoreData {
                session: crate::store::Session {
                    paths: vec![dir.join("gone.md").display().to_string()],
                    active: 0,
                },
                ..Default::default()
            };

            let b = build_with(CliArgs::default(), &store);

            assert!(b.document.is_none());
            assert!(b.document_error.is_none(), "復元の失敗は通知に出さない");
            assert!(b.session.is_empty());
            std::fs::remove_dir_all(&dir).ok();
        }
    }
}
