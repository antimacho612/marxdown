//! フロントエンドの `SETTINGS_SCHEMA` を、設定の定義から作る。

use std::ops::RangeInclusive;

use serde::Serialize;
use serde_json::Value;
use ts_rs::{Config, TS};

use super::rules::*;
use super::schema::{Ruler, Settings};
use crate::glob::{MAX_PATTERNS, MAX_PATTERN_LEN};

#[derive(Serialize)]
#[serde(tag = "kind", rename_all_fields = "camelCase")]
pub(super) enum Entry {
    #[serde(rename = "enum")]
    Choice { values: Vec<String>, default: Value },
    #[serde(rename = "number")]
    Number {
        default: Value,
        min: Value,
        max: Value,
    },
    #[serde(rename = "boolean")]
    Toggle { default: bool },
    #[serde(rename = "string")]
    Text { default: String },
    #[serde(rename = "ruler[]")]
    Rulers {
        default: Vec<Ruler>,
        min: Value,
        max: Value,
        max_length: usize,
    },
    #[serde(rename = "string[]")]
    List {
        default: Vec<String>,
        max_length: usize,
        max_item_length: usize,
    },
}

pub(super) trait Describe<T> {
    fn describe(&self, default: T) -> Entry;
}

impl Describe<bool> for Toggle {
    fn describe(&self, default: bool) -> Entry {
        Entry::Toggle { default }
    }
}

impl<T: Serialize + TS> Describe<T> for Choice {
    fn describe(&self, default: T) -> Entry {
        let union = T::inline(&Config::new());
        Entry::Choice {
            values: union
                .split(" | ")
                .map(|value| value.trim_matches('"').to_owned())
                .collect(),
            default: serde_json::to_value(default).unwrap(),
        }
    }
}

impl Describe<String> for Text {
    fn describe(&self, default: String) -> Entry {
        Entry::Text { default }
    }
}

impl Describe<String> for ThemeId {
    fn describe(&self, default: String) -> Entry {
        Entry::Text { default }
    }
}

fn json(value: f64) -> Value {
    if value.fract() == 0.0 {
        Value::from(value as i64)
    } else {
        Value::from(value)
    }
}

fn number(default: f64, range: &RangeInclusive<f64>) -> Entry {
    Entry::Number {
        default: json(default),
        min: json(*range.start()),
        max: json(*range.end()),
    }
}

impl Describe<f64> for Number {
    fn describe(&self, default: f64) -> Entry {
        number(default, &self.0)
    }
}

impl Describe<f64> for Integer {
    fn describe(&self, default: f64) -> Entry {
        number(default, &self.0)
    }
}

impl Describe<Vec<Ruler>> for Rulers {
    fn describe(&self, default: Vec<Ruler>) -> Entry {
        Entry::Rulers {
            default,
            min: json(*self.columns.start()),
            max: json(*self.columns.end()),
            max_length: self.max_length,
        }
    }
}

fn list(default: Vec<String>, max_length: usize, max_item_length: usize) -> Entry {
    Entry::List {
        default,
        max_length,
        max_item_length,
    }
}

impl Describe<Vec<String>> for Locales {
    fn describe(&self, default: Vec<String>) -> Entry {
        list(default, self.max_length, self.max_item_length)
    }
}

impl Describe<Vec<String>> for Patterns {
    fn describe(&self, default: Vec<String>) -> Entry {
        list(default, MAX_PATTERNS, MAX_PATTERN_LEN)
    }
}

impl Describe<Vec<String>> for Paths {
    fn describe(&self, default: Vec<String>) -> Entry {
        list(default, self.max_length, self.max_item_length)
    }
}

pub(crate) fn typescript() -> String {
    let entries: String = Settings::describe()
        .iter()
        .map(|(key, entry)| {
            format!(
                "  {}: {},\n",
                serde_json::json!(key),
                serde_json::to_string(entry).unwrap()
            )
        })
        .collect();
    format!(
        "import type {{ SettingsSchema }} from './settings-schema';\n\n\
         export const SETTINGS_SCHEMA: SettingsSchema = {{\n{entries}}};\n"
    )
}
