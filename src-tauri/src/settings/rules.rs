//! 設定ごとの値の読み取り方。`None` は既定値に戻すことを表す。

use std::ops::RangeInclusive;

use serde::de::DeserializeOwned;
use serde_json::Value;

use super::schema::Ruler;
use crate::glob::MAX_PATTERNS;

pub(super) trait Rule<T> {
    fn read(&self, raw: Value) -> Option<T>;
}

fn parse<T: DeserializeOwned>(raw: Value) -> Option<T> {
    serde_json::from_value(raw).ok()
}

pub(super) struct Toggle;

impl Rule<bool> for Toggle {
    fn read(&self, raw: Value) -> Option<bool> {
        parse(raw)
    }
}

pub(super) struct Choice;

impl<T: DeserializeOwned> Rule<T> for Choice {
    fn read(&self, raw: Value) -> Option<T> {
        parse(raw)
    }
}

pub(super) struct Text;

impl Rule<String> for Text {
    fn read(&self, raw: Value) -> Option<String> {
        parse(raw)
    }
}

pub(super) struct Number(pub(super) RangeInclusive<f64>);

impl Rule<f64> for Number {
    fn read(&self, raw: Value) -> Option<f64> {
        clamp(parse(raw)?, &self.0)
    }
}

pub(super) struct Integer(pub(super) RangeInclusive<f64>);

impl Rule<f64> for Integer {
    fn read(&self, raw: Value) -> Option<f64> {
        clamp(parse(raw)?, &self.0).map(f64::round)
    }
}

fn clamp(value: f64, range: &RangeInclusive<f64>) -> Option<f64> {
    value
        .is_finite()
        .then(|| value.clamp(*range.start(), *range.end()))
}

/// 打ち間違いと未適用を利用者が区別できるよう、知らない値も保持する（ADR-0014）。
pub(super) struct ThemeId;

impl Rule<String> for ThemeId {
    fn read(&self, raw: Value) -> Option<String> {
        let value: String = parse(raw)?;
        let ok = !value.is_empty()
            && value.len() <= 64
            && value
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
        ok.then_some(value)
    }
}

pub(super) struct Rulers {
    pub(super) columns: RangeInclusive<f64>,
    pub(super) max_length: usize,
}

impl Rule<Vec<Ruler>> for Rulers {
    fn read(&self, raw: Value) -> Option<Vec<Ruler>> {
        let values: Vec<Ruler> = parse(raw)?;
        Some(
            values
                .into_iter()
                .filter_map(|ruler| self.sanitize(ruler))
                .take(self.max_length)
                .collect(),
        )
    }
}

impl Rulers {
    fn sanitize(&self, ruler: Ruler) -> Option<Ruler> {
        let column = |v: f64| clamp(v, &self.columns).map(f64::round);
        match ruler {
            Ruler::Column(at) => column(at).map(Ruler::Column),
            Ruler::Styled { column: at, color } => Some(Ruler::Styled {
                column: column(at)?,
                color: color.filter(|c| is_hex_color(c)),
            }),
        }
    }
}

/// NOTE: Monaco は色を検証せずに `box-shadow` へ埋め込むため、任意の文字列を通すと編集面を塗りつぶせる。
fn is_hex_color(value: &str) -> bool {
    value.strip_prefix('#').is_some_and(|hex| {
        matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit())
    })
}

pub(super) struct Locales {
    pub(super) max_length: usize,
    pub(super) max_item_length: usize,
}

impl Rule<Vec<String>> for Locales {
    fn read(&self, raw: Value) -> Option<Vec<String>> {
        let values: Vec<String> = match raw {
            Value::String(one) => vec![one],
            other => parse(other)?,
        };
        Some(
            values
                .into_iter()
                .map(|v| v.trim().to_owned())
                .filter(|v| {
                    !v.is_empty()
                        && v.len() <= self.max_item_length
                        && v.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
                })
                .take(self.max_length)
                .collect(),
        )
    }
}

/// 長すぎるパターンは、照合するときに無視される。
pub(super) struct Patterns;

impl Rule<Vec<String>> for Patterns {
    fn read(&self, raw: Value) -> Option<Vec<String>> {
        let values: Vec<String> = parse(raw)?;
        Some(
            values
                .into_iter()
                .filter(|v| !v.trim().is_empty())
                .take(MAX_PATTERNS)
                .collect(),
        )
    }
}

pub(super) struct Paths {
    pub(super) max_length: usize,
    pub(super) max_item_length: usize,
}

impl Rule<Vec<String>> for Paths {
    fn read(&self, raw: Value) -> Option<Vec<String>> {
        let values: Vec<String> = parse(raw)?;
        Some(
            values
                .into_iter()
                .map(|v| v.trim().to_owned())
                .filter(|v| !v.is_empty() && v.chars().count() <= self.max_item_length)
                .take(self.max_length)
                .collect(),
        )
    }
}
