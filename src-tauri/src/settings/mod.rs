//! `settings.json` は利用者が書くファイルのため、読めないときも上書きしない。
//! 版は持たず、互換性はキー単位で保つ。

mod rules;
mod schema;
mod service;
#[cfg(test)]
pub(crate) mod table;

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::document::atomic;
use crate::error::CoreResult;

pub use schema::*;
pub use service::SettingsService;

const FILE_NAME: &str = "settings.json";

/// NOTE: `broken` がある間は書き戻してはいけない。
#[derive(Debug, Clone, Default, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SettingsLoad {
    pub values: Settings,
    pub broken: Option<SettingsProblem>,
}

// NOTE: `PathBuf` の Serialize は非 UTF-8 で失敗し、初期ペイロードごと失われるため、文字列で持つ。
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SettingsProblem {
    pub path: String,
    pub message: String,
}

pub fn settings_path(identifier: &str) -> Option<PathBuf> {
    Some(crate::store::config_dir(identifier)?.join(FILE_NAME))
}

pub fn load(path: Option<&Path>) -> SettingsLoad {
    let Some(path) = path else {
        return SettingsLoad::default();
    };

    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return SettingsLoad::default(),
        Err(e) => return broken(path, e.to_string()),
    };

    match serde_json::from_str::<serde_json::Value>(&text) {
        Ok(serde_json::Value::Object(map)) => SettingsLoad {
            values: Settings::from_map(map),
            broken: None,
        },
        Ok(_) => broken(path, "設定ファイルの最上位がオブジェクトではない".into()),
        Err(e) => broken(path, e.to_string()),
    }
}

fn broken(path: &Path, message: String) -> SettingsLoad {
    SettingsLoad {
        values: Settings::default(),
        broken: Some(SettingsProblem {
            path: path.display().to_string(),
            message,
        }),
    }
}

pub fn save(path: &Path, settings: &Settings) -> CoreResult<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let json = serde_json::to_string_pretty(&settings.to_map())
        .map_err(|e| crate::error::CoreError::Io(e.to_string()))?;
    atomic::write(path, format!("{json}\n").as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let d =
            std::env::temp_dir().join(format!("marxdown-settings-{}-{}", tag, std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn write_settings_file(dir: &Path, body: &str) -> PathBuf {
        let p = dir.join(FILE_NAME);
        std::fs::write(&p, body).unwrap();
        p
    }

    #[test]
    fn a_missing_file_is_not_broken() {
        let d = temp_dir("missing");
        let loaded = load(Some(&d.join("nope.json")));
        assert!(
            loaded.broken.is_none(),
            "初回起動でファイルが無いのは壊れていない"
        );
        assert_eq!(loaded.values, Settings::default());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_corrupt_file_falls_back_to_defaults_without_touching_the_file() {
        let d = temp_dir("corrupt");
        let body = "{ \"theme\": \"dark\",,, 直している途中";
        let p = write_settings_file(&d, body);

        let loaded = load(Some(&p));

        assert_eq!(loaded.values, Settings::default());
        assert!(loaded.broken.is_some(), "壊れている事実を運ぶ");
        assert_eq!(
            std::fs::read_to_string(&p).unwrap(),
            body,
            "ユーザーが手で書いたファイルを 1 バイトも変えない"
        );
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_non_object_root_is_broken() {
        let d = temp_dir("array");
        let p = write_settings_file(&d, "[1, 2, 3]");
        assert!(load(Some(&p)).broken.is_some());
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn unknown_keys_survive_a_write() {
        let d = temp_dir("unknown");
        let p = write_settings_file(
            &d,
            r#"{"theme":"dark","editor.futureKey":42,"my.experiment":{"a":[1]}}"#,
        );

        let loaded = load(Some(&p));
        assert_eq!(loaded.values.extra.len(), 2);

        let patched = loaded.values.patched(serde_json::Map::from_iter([(
            "theme".to_string(),
            serde_json::Value::from("light"),
        )]));
        save(&p, &patched).unwrap();

        let back = load(Some(&p));
        assert_eq!(back.values.theme, Theme::Light);
        assert_eq!(
            back.values.extra["editor.futureKey"],
            serde_json::Value::from(42)
        );
        assert_eq!(
            back.values.extra["my.experiment"]["a"][0],
            serde_json::Value::from(1)
        );
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_saved_file_uses_the_dotted_keys() {
        let d = temp_dir("shape");
        let p = d.join(FILE_NAME);
        save(&p, &Settings::default()).unwrap();

        let text = std::fs::read_to_string(&p).unwrap();
        assert!(text.contains("\"preview.fontSize\""), "{text}");
        assert!(text.contains("\"editor.guides.indentation\""), "{text}");
        assert!(!text.contains("\"version\""), "版管理は持たない");
        assert!(text.ends_with('\n'));
        std::fs::remove_dir_all(&d).ok();
    }

    #[test]
    fn a_round_trip_through_the_file_preserves_values() {
        let d = temp_dir("roundtrip");
        let p = d.join(FILE_NAME);
        let settings = Settings {
            theme: Theme::Dark,
            editor_font_family: "Cascadia Code".into(),
            editor_line_height: 1.4,
            editor_rulers: vec![
                Ruler::Column(80.0),
                Ruler::Styled {
                    column: 100.0,
                    color: Some("#ff000080".into()),
                },
            ],
            editor_word_wrap: WordWrap::Bounded,
            preview_code_font_family: "BIZ UD Gothic".into(),
            preview_font_family: "Noto Sans JP".into(),
            preview_line_height: 1.9,
            window_close_to_tray: false,
            window_launch_at_login: true,
            ..Settings::default()
        };
        save(&p, &settings).unwrap();

        let back = load(Some(&p)).values;

        assert_eq!(back, settings);
        std::fs::remove_dir_all(&d).ok();
    }
}
