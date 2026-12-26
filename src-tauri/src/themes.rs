//! 中身の検証はフロント側が行う（ADR-0014 / ADR-0006）。

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::CoreResult;

const DIR_NAME: &str = "themes";

pub const MAX_THEME_BYTES: u64 = 64 * 1024;

pub const MAX_THEMES: usize = 100;

pub const MIGRATED_EDITOR_ID: &str = "editor-custom";

pub const MIGRATED_PREVIEW_ID: &str = "preview-custom";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct UserTheme {
    pub id: String,
    pub declarations: String,
}

/// `themes/` の場所。決められない環境では `None` になる。
pub struct ThemesDir(pub Option<PathBuf>);

pub fn themes_dir(identifier: &str) -> Option<PathBuf> {
    Some(crate::store::config_dir(identifier)?.join(DIR_NAME))
}

/// NOTE: 属性セレクタへ埋め込むため、引用符やバックスラッシュを含む名前を通すと文字列を抜け出せる。
fn valid_id(stem: &str) -> bool {
    !stem.is_empty()
        && stem.len() <= 64
        && stem
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn load_all(dir: Option<&Path>) -> Vec<UserTheme> {
    let Some(dir) = dir else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut themes = Vec::new();
    for entry in entries.flatten() {
        if themes.len() >= MAX_THEMES {
            break;
        }
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("css") {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if !valid_id(stem) {
            continue;
        }
        match std::fs::metadata(&path) {
            Ok(meta) if meta.len() <= MAX_THEME_BYTES => {}
            _ => continue,
        }
        let Ok(declarations) = std::fs::read_to_string(&path) else {
            continue;
        };
        themes.push(UserTheme {
            id: stem.to_owned(),
            declarations,
        });
    }

    themes.sort_by(|a, b| a.id.cmp(&b.id));
    themes
}

pub fn ensure_dir(dir: &Path) -> CoreResult<()> {
    std::fs::create_dir_all(dir)?;

    let sample = dir.join("README.css");
    if !sample.exists() {
        crate::document::atomic::write(
            sample.as_path(),
            crate::i18n::text().themes_template.as_bytes(),
        )?;
    }
    Ok(())
}

pub fn find(dir: Option<&Path>, id: &str) -> Option<UserTheme> {
    if id == crate::settings::DEFAULT_THEME_ID || !valid_id(id) {
        return None;
    }
    let path = dir?.join(format!("{id}.css"));

    match std::fs::metadata(&path) {
        Ok(meta) if meta.len() <= MAX_THEME_BYTES => {}
        _ => return None,
    }
    let declarations = std::fs::read_to_string(&path).ok()?;

    Some(UserTheme {
        id: id.to_owned(),
        declarations,
    })
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Migrated {
    pub preview: bool,
    pub editor: bool,
}

/// `:scope { … }` は、配色として包むと CSS のネスト規則になり、外側のセレクタに一致する。
pub fn migrate_legacy_css(identifier: &str) -> Migrated {
    let Some(config) = crate::store::config_dir(identifier) else {
        return Migrated::default();
    };
    migrate_legacy_css_in(&config)
}

fn migrate_legacy_css_in(config: &Path) -> Migrated {
    Migrated {
        preview: move_into_themes(config, "preview.css", MIGRATED_PREVIEW_ID),
        editor: move_into_themes(config, "editor.css", MIGRATED_EDITOR_ID),
    }
}

fn move_into_themes(config: &Path, legacy_name: &str, id: &str) -> bool {
    let legacy = config.join(legacy_name);
    if !legacy.exists() {
        return false;
    }

    let dir = config.join(DIR_NAME);
    let target = dir.join(format!("{id}.css"));
    if target.exists() {
        return false;
    }
    if std::fs::create_dir_all(&dir).is_err() {
        return false;
    }
    std::fs::rename(&legacy, &target).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::DEFAULT_THEME_ID;

    fn temp_dir(tag: &str) -> PathBuf {
        let d =
            std::env::temp_dir().join(format!("marxdown-themes-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn a_missing_directory_is_a_normal_state() {
        let d = temp_dir("missing");
        assert!(load_all(Some(&d.join("themes"))).is_empty());
        assert!(load_all(None).is_empty());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn css_files_become_themes_named_after_the_file() {
        let d = temp_dir("load");
        std::fs::write(d.join("vesper.css"), "--mx-color-bg: #101010;").unwrap();
        std::fs::write(d.join("notes.txt"), "無関係なファイル").unwrap();

        let loaded = load_all(Some(&d));

        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].id, "vesper");
        assert_eq!(loaded[0].declarations, "--mx-color-bg: #101010;");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn themes_are_sorted_by_name() {
        let d = temp_dir("sort");
        for id in ["zeta", "alpha", "mid"] {
            std::fs::write(d.join(format!("{id}.css")), "--mx-color-bg: #000000;").unwrap();
        }

        let ids: Vec<_> = load_all(Some(&d)).into_iter().map(|t| t.id).collect();

        assert_eq!(ids, vec!["alpha", "mid", "zeta"]);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_name_that_could_escape_the_selector_is_skipped() {
        let d = temp_dir("escape");
        std::fs::write(d.join("ok_name-1.css"), "--mx-color-bg: #000000;").unwrap();
        std::fs::write(d.join("bad'name.css"), "--mx-color-bg: #000000;").unwrap();
        std::fs::write(d.join("bad name.css"), "--mx-color-bg: #000000;").unwrap();

        let ids: Vec<_> = load_all(Some(&d)).into_iter().map(|t| t.id).collect();

        assert_eq!(ids, vec!["ok_name-1"]);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_file_over_the_limit_is_skipped() {
        let d = temp_dir("large");
        std::fs::write(d.join("small.css"), "--mx-color-bg: #000000;").unwrap();
        std::fs::write(d.join("huge.css"), "a".repeat(MAX_THEME_BYTES as usize + 1)).unwrap();

        let ids: Vec<_> = load_all(Some(&d)).into_iter().map(|t| t.id).collect();

        assert_eq!(ids, vec!["small"]);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_count_is_capped() {
        let d = temp_dir("many");
        for i in 0..(MAX_THEMES + 10) {
            std::fs::write(d.join(format!("t{i:04}.css")), "--mx-color-bg: #000000;").unwrap();
        }

        assert_eq!(load_all(Some(&d)).len(), MAX_THEMES);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_selected_theme_can_be_read_alone() {
        let d = temp_dir("find");
        std::fs::write(d.join("vesper.css"), "--mx-color-bg: #101010;").unwrap();

        assert_eq!(
            find(Some(&d), "vesper").map(|t| t.declarations),
            Some("--mx-color-bg: #101010;".to_owned())
        );
        assert_eq!(find(Some(&d), "dracula"), None);
        assert_eq!(find(Some(&d), DEFAULT_THEME_ID), None);
        assert_eq!(find(Some(&d), "../../etc/passwd"), None);
        assert_eq!(find(None, "vesper"), None);
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_legacy_css_files_move_into_the_themes_directory() {
        let d = temp_dir("migrate");
        std::fs::write(d.join("editor.css"), ":scope { --mx-color-bg: #1a1b26 }").unwrap();
        std::fs::write(d.join("preview.css"), "h1 { color: rebeccapurple }").unwrap();

        assert_eq!(
            migrate_legacy_css_in(&d),
            Migrated {
                preview: true,
                editor: true
            }
        );

        assert!(!d.join("editor.css").exists(), "2 枚残さない");
        assert!(!d.join("preview.css").exists(), "2 枚残さない");
        assert_eq!(
            std::fs::read_to_string(d.join(DIR_NAME).join(format!("{MIGRATED_PREVIEW_ID}.css")))
                .unwrap(),
            "h1 { color: rebeccapurple }"
        );
        let ids: Vec<_> = load_all(Some(&d.join(DIR_NAME)))
            .into_iter()
            .map(|t| t.id)
            .collect();
        assert_eq!(ids, vec![MIGRATED_EDITOR_ID, MIGRATED_PREVIEW_ID]);

        assert_eq!(migrate_legacy_css_in(&d), Migrated::default());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn nothing_happens_without_a_legacy_file() {
        let d = temp_dir("migrate-none");
        assert_eq!(migrate_legacy_css_in(&d), Migrated::default());
        assert!(!d.join(DIR_NAME).exists(), "空のディレクトリも作らない");
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn the_template_is_one_comment_and_nothing_else() {
        for template in crate::i18n::all_themes_templates() {
            let trimmed = template.trim();
            assert!(trimmed.starts_with("/*"), "{template}");
            assert!(trimmed.ends_with("*/"), "{template}");
            assert_eq!(trimmed.matches("*/").count(), 1, "{template}");
        }
    }

    #[test]
    fn the_template_is_written_only_when_it_is_missing() {
        let d = temp_dir("ensure").join("themes");

        ensure_dir(&d).unwrap();
        assert_eq!(
            std::fs::read_to_string(d.join("README.css")).unwrap(),
            crate::i18n::text().themes_template
        );

        std::fs::write(d.join("README.css"), "書き換えた").unwrap();
        ensure_dir(&d).unwrap();
        assert_eq!(
            std::fs::read_to_string(d.join("README.css")).unwrap(),
            "書き換えた"
        );
        std::fs::remove_dir_all(d.parent().unwrap()).ok();
    }
}
