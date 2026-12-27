use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::rules::*;

pub const DEFAULT_THEME_ID: &str = "default";
pub const DEFAULT_EDITOR_PASTE_IMAGE_DIRECTORY: &str = "${documentFileName}.assets";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum UiLanguage {
    Auto,
    Ja,
    En,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum TableStyle {
    Lines,
    Grid,
    Zebra,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum FrontMatterStyle {
    Table,
    Code,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum WordWrap {
    Off,
    On,
    WordWrapColumn,
    Bounded,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum WrappingIndent {
    None,
    Same,
    Indent,
    DeepIndent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum LineNumbers {
    Off,
    On,
    Relative,
    Interval,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum RenderWhitespace {
    None,
    Boundary,
    Selection,
    Trailing,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum RenderLineHighlight {
    None,
    Gutter,
    Line,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum CursorStyle {
    Line,
    Block,
    Underline,
    LineThin,
    BlockOutline,
    UnderlineThin,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum CursorBlinking {
    Blink,
    Smooth,
    Phase,
    Expand,
    Solid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(untagged)]
pub enum Ruler {
    Column(f64),
    Styled {
        column: f64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[cfg_attr(test, ts(optional))]
        color: Option<String>,
    },
}

/// 1 行が設定 1 つを表し、`キー => フィールド: 型 = 既定値, 読み取り方;` の順に書く。
/// フロントエンドの型と表（`SETTINGS_SCHEMA`）も、この定義から生成する。
macro_rules! settings {
    ($($(#[$doc:meta])* $key:literal => $field:ident: $type:ty = $default:expr, $rule:expr;)+) => {
        #[derive(Debug, Clone, PartialEq, Serialize)]
        #[cfg_attr(test, derive(ts_rs::TS))]
        pub struct Settings {
            $($(#[$doc])* #[serde(rename = $key)] pub $field: $type,)+

            #[serde(flatten)]
            #[cfg_attr(test, ts(skip))]
            pub extra: Map<String, Value>,
        }

        impl Default for Settings {
            fn default() -> Self {
                Self { $($field: $default,)+ extra: Map::new() }
            }
        }

        impl Settings {
            pub(super) fn from_map(mut map: Map<String, Value>) -> Self {
                Self {
                    $($field: map.remove($key).and_then(|raw| $rule.read(raw)).unwrap_or_else(|| $default),)+
                    extra: map,
                }
            }

            #[cfg(test)]
            pub(super) fn describe() -> Vec<(&'static str, super::table::Entry)> {
                use super::table::Describe;
                vec![$(($key, $rule.describe($default)),)+]
            }
        }
    };
}

settings! {
    "theme" => theme: Theme = Theme::System, Choice;

    "editor.bracketPairColorization.enabled" => editor_bracket_pair_colorization_enabled: bool = false, Toggle;
    "editor.cursorBlinking" => editor_cursor_blinking: CursorBlinking = CursorBlinking::Blink, Choice;
    "editor.cursorStyle" => editor_cursor_style: CursorStyle = CursorStyle::Line, Choice;
    "editor.cursorSurroundingLines" => editor_cursor_surrounding_lines: f64 = 0.0, Integer(0.0..=30.0);
    "editor.find.showMatchesInScrollbar" => editor_find_show_matches_in_scrollbar: bool = true, Toggle;
    /// 空文字は `tokens.css` のコード用フォントを表す。
    "editor.fontFamily" => editor_font_family: String = String::new(), Text;
    "editor.fontLigatures" => editor_font_ligatures: bool = true, Toggle;
    "editor.fontSize" => editor_font_size: f64 = 14.0, Number(8.0..=72.0);
    "editor.guides.indentation" => editor_guides_indentation: bool = true, Toggle;
    "editor.insertSpaces" => editor_insert_spaces: bool = true, Toggle;
    "editor.letterSpacing" => editor_letter_spacing: f64 = 0.0, Number(-2.0..=10.0);
    /// 倍率。Monaco は 0 より大きく 8 未満の値を倍率と解釈する。
    "editor.lineHeight" => editor_line_height: f64 = 1.6, Number(1.0..=3.0);
    "editor.lineNumbers" => editor_line_numbers: LineNumbers = LineNumbers::On, Choice;
    "editor.minimap.enabled" => editor_minimap_enabled: bool = false, Toggle;
    "editor.padding.top" => editor_padding_top: f64 = 12.0, Integer(0.0..=100.0);
    "editor.pasteImage.directory" => editor_paste_image_directory: String = DEFAULT_EDITOR_PASTE_IMAGE_DIRECTORY.to_owned(), Text;
    "editor.renderControlCharacters" => editor_render_control_characters: bool = true, Toggle;
    "editor.renderLineHighlight" => editor_render_line_highlight: RenderLineHighlight = RenderLineHighlight::Line, Choice;
    "editor.renderWhitespace" => editor_render_whitespace: RenderWhitespace = RenderWhitespace::None, Choice;
    "editor.rulers" => editor_rulers: Vec<Ruler> = Vec::new(), Rulers { columns: 1.0..=500.0, max_length: 8 };
    "editor.scrollBeyondLastLine" => editor_scroll_beyond_last_line: bool = true, Toggle;
    "editor.stickyScroll.enabled" => editor_sticky_scroll_enabled: bool = true, Toggle;
    /// 選択肢に `themes/` のファイルを含み、存在を判定できないため、文字列で持つ（ADR-0014）。
    "editor.theme" => editor_theme: String = DEFAULT_THEME_ID.to_owned(), ThemeId;
    "editor.tabSize" => editor_tab_size: f64 = 2.0, Integer(1.0..=8.0);
    // NOTE: 空では、日本語の文が句読点か空白まで 1 語として扱われる。
    // 長さの上限は BCP 47 の実装が最低限扱うべき値（RFC 5646 §4.4.1）に合わせる。
    "editor.wordSegmenterLocales" => editor_word_segmenter_locales: Vec<String> = vec!["ja".to_owned()], Locales { max_length: 8, max_item_length: 35 };
    "editor.wordSeparators" => editor_word_separators: String = r#"`~!@#$%^&*()-=+[{]}\|;:'",.<>/?"#.to_owned(), Text;
    "editor.wordWrap" => editor_word_wrap: WordWrap = WordWrap::On, Choice;
    "editor.wordWrapColumn" => editor_word_wrap_column: f64 = 80.0, Integer(20.0..=500.0);
    "editor.wordWrapIndicator" => editor_word_wrap_indicator: bool = false, Toggle;
    "editor.wrappingIndent" => editor_wrapping_indent: WrappingIndent = WrappingIndent::Same, Choice;

    "explorer.exclude" => explorer_exclude: Vec<String> = Vec::new(), Patterns;
    "explorer.temporaryTab" => explorer_temporary_tab: bool = true, Toggle;

    "markdown.abbreviations" => markdown_abbreviations: bool = false, Toggle;
    "markdown.definitionLists" => markdown_definition_lists: bool = false, Toggle;
    "markdown.insertions" => markdown_insertions: bool = false, Toggle;
    "markdown.marks" => markdown_marks: bool = false, Toggle;
    "markdown.multilineTables" => markdown_multiline_tables: bool = false, Toggle;
    "markdown.subscript" => markdown_subscript: bool = false, Toggle;
    "markdown.superscript" => markdown_superscript: bool = false, Toggle;

    "marp.themes" => marp_themes: Vec<String> = Vec::new(), Paths { max_length: 32, max_item_length: 1024 };

    "outline.maxDepth" => outline_max_depth: f64 = 6.0, Integer(1.0..=6.0);

    // NOTE: 具体的なフォント名を書くと、そのフォントが無い環境で `tokens.css` の混植スタックが無効になる。
    /// 空文字は `tokens.css` のコード用フォントを表す。
    "preview.codeFontFamily" => preview_code_font_family: String = String::new(), Text;
    "preview.fontFamily" => preview_font_family: String = String::new(), Text;
    "preview.fontSize" => preview_font_size: f64 = 16.0, Number(8.0..=72.0);
    "preview.frontMatter" => preview_front_matter: FrontMatterStyle = FrontMatterStyle::Table, Choice;
    "preview.highlightChanges" => preview_highlight_changes: bool = true, Toggle;
    "preview.lineHeight" => preview_line_height: f64 = 1.75, Number(1.0..=3.0);
    /// 単位は `ch`。
    "preview.maxWidth" => preview_max_width: f64 = 72.0, Number(20.0..=200.0);
    "preview.softBreak" => preview_soft_break: bool = false, Toggle;
    "preview.tableStyle" => preview_table_style: TableStyle = TableStyle::Lines, Choice;
    "preview.theme" => preview_theme: String = DEFAULT_THEME_ID.to_owned(), ThemeId;

    "ui.language" => ui_language: UiLanguage = UiLanguage::Auto, Choice;

    "update.autoCheck" => update_auto_check: bool = true, Toggle;

    "window.closeToTray" => window_close_to_tray: bool = true, Toggle;
    "window.launchAtLogin" => window_launch_at_login: bool = false, Toggle;
}

impl Settings {
    pub(super) fn to_map(&self) -> Map<String, Value> {
        match serde_json::to_value(self) {
            Ok(Value::Object(map)) => map,
            _ => Map::new(),
        }
    }

    pub fn patched(&self, patch: Map<String, Value>) -> Self {
        let mut map = self.to_map();
        for (key, value) in patch {
            if value.is_null() {
                map.remove(&key);
            } else {
                map.insert(key, value);
            }
        }
        Self::from_map(map)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_keys_fall_back_to_defaults() {
        let s = Settings::from_map(serde_json::from_str(r#"{"theme":"dark"}"#).unwrap());

        assert_eq!(s.theme, Theme::Dark);
        assert_eq!(s.preview_font_size, 16.0);
        assert_eq!(s.editor_font_size, 14.0);
        assert!(s.window_close_to_tray, "常駐が既定（ADR-0004）");
        assert!(
            !s.window_launch_at_login,
            "自動起動は既定で OFF（ADR-0022）"
        );
    }

    #[test]
    fn the_editor_does_not_inherit_the_preview_typography() {
        let d = Settings::default();
        assert_ne!(d.editor_font_size, d.preview_font_size);
        assert_ne!(d.editor_line_height, d.preview_line_height);
    }

    #[test]
    fn a_key_with_the_wrong_type_falls_back_without_breaking_the_rest() {
        let s = Settings::from_map(
            serde_json::from_str(r#"{"editor.tabSize":"ふたつ","editor.wordWrap":"off"}"#).unwrap(),
        );

        assert_eq!(s.editor_tab_size, 2.0, "キー単位で倒す");
        assert_eq!(s.editor_word_wrap, WordWrap::Off);
    }

    #[test]
    fn vscode_spellings_are_accepted() {
        let s = Settings::from_map(
            serde_json::from_str(
                r#"{
                    "editor.wordWrap":"wordWrapColumn",
                    "editor.cursorStyle":"line-thin",
                    "editor.renderWhitespace":"boundary",
                    "editor.lineNumbers":"relative",
                    "editor.cursorBlinking":"phase",
                    "editor.renderLineHighlight":"gutter",
                    "editor.guides.indentation":false,
                    "editor.minimap.enabled":true,
                    "editor.wrappingIndent":"deepIndent",
                    "editor.padding.top":24,
                    "editor.bracketPairColorization.enabled":true
                }"#,
            )
            .unwrap(),
        );

        assert_eq!(s.editor_word_wrap, WordWrap::WordWrapColumn);
        assert_eq!(s.editor_cursor_style, CursorStyle::LineThin);
        assert_eq!(s.editor_render_whitespace, RenderWhitespace::Boundary);
        assert_eq!(s.editor_line_numbers, LineNumbers::Relative);
        assert_eq!(s.editor_cursor_blinking, CursorBlinking::Phase);
        assert_eq!(s.editor_render_line_highlight, RenderLineHighlight::Gutter);
        assert!(!s.editor_guides_indentation);
        assert!(s.editor_minimap_enabled);
        assert_eq!(s.editor_wrapping_indent, WrappingIndent::DeepIndent);
        assert_eq!(s.editor_padding_top, 24.0);
        assert!(s.editor_bracket_pair_colorization_enabled);
        assert!(
            s.extra.is_empty(),
            "3 階層に見えるキーも既知のキーとして拾う"
        );
    }

    #[test]
    fn enums_round_trip_through_the_file_shape() {
        let s = Settings {
            editor_cursor_style: CursorStyle::BlockOutline,
            editor_word_wrap: WordWrap::Bounded,
            ..Settings::default()
        };

        let map = s.to_map();
        assert_eq!(map["editor.cursorStyle"], Value::from("block-outline"));
        assert_eq!(map["editor.wordWrap"], Value::from("bounded"));
        assert_eq!(Settings::from_map(map), s);
    }

    #[test]
    fn the_two_surfaces_pick_palettes_independently() {
        let d = Settings::default();
        assert_eq!(d.preview_theme, DEFAULT_THEME_ID);
        assert_eq!(d.editor_theme, DEFAULT_THEME_ID);

        let s = Settings::from_map(
            serde_json::from_str(r#"{"preview.theme":"solarized","editor.theme":"dracula"}"#)
                .unwrap(),
        );
        assert_eq!(s.preview_theme, "solarized");
        assert_eq!(s.editor_theme, "dracula");
    }

    #[test]
    fn an_unknown_theme_is_kept() {
        let s = Settings::from_map(
            serde_json::from_str(r#"{"preview.theme":"my-own-theme","editor.theme":"another"}"#)
                .unwrap(),
        );
        assert_eq!(s.preview_theme, "my-own-theme");
        assert_eq!(s.to_map()["preview.theme"], Value::from("my-own-theme"));
        assert_eq!(s.editor_theme, "another");
        assert_eq!(s.to_map()["editor.theme"], Value::from("another"));
    }

    #[test]
    fn a_theme_that_could_escape_the_selector_falls_back() {
        for bad in ["dark';}html{display:none}", "", "a b", "../../etc"] {
            for key in ["preview.theme", "editor.theme"] {
                let mut map = Map::new();
                map.insert(key.to_owned(), Value::from(bad));
                map.insert("theme".to_owned(), Value::from("dark"));

                let s = Settings::from_map(map);
                assert_eq!(s.preview_theme, DEFAULT_THEME_ID, "{key} {bad}");
                assert_eq!(s.editor_theme, DEFAULT_THEME_ID, "{key} {bad}");
                assert_eq!(s.theme, Theme::Dark, "{key} {bad}");
            }
        }
    }

    #[test]
    fn out_of_range_numbers_are_clamped_in_memory() {
        let s = Settings::from_map(
            serde_json::from_str(
                r#"{"preview.fontSize":0,"preview.maxWidth":100000,"editor.tabSize":99}"#,
            )
            .unwrap(),
        );

        assert_eq!(s.preview_font_size, 8.0);
        assert_eq!(s.preview_max_width, 200.0);
        assert_eq!(s.editor_tab_size, 8.0);
    }

    #[test]
    fn integer_only_values_are_rounded() {
        let s = Settings::from_map(
            serde_json::from_str(r#"{"editor.tabSize":2.7,"editor.padding.top":11.4}"#).unwrap(),
        );

        assert_eq!(s.editor_tab_size, 3.0);
        assert_eq!(s.editor_padding_top, 11.0);
    }

    #[test]
    fn rulers_are_clamped_and_capped() {
        let s = Settings::from_map(
            serde_json::from_str(r#"{"editor.rulers":[80,100.6,99999,1,2,3,4,5,6,7]}"#).unwrap(),
        );

        assert_eq!(
            s.editor_rulers,
            [80.0, 101.0, 500.0, 1.0, 2.0, 3.0, 4.0, 5.0].map(Ruler::Column)
        );
    }

    #[test]
    fn a_ruler_list_with_a_bad_element_falls_back_to_none() {
        for bad in [
            r#"[80,"ひゃく"]"#,
            r##"[80,{"color":"#ff0000"}]"##,
            r#"[80,{"column":"100"}]"#,
            r#"[80,{"column":100,"color":255}]"#,
        ] {
            let s = Settings::from_map(
                serde_json::from_str(&format!(r#"{{"editor.rulers":{bad}}}"#)).unwrap(),
            );
            assert!(s.editor_rulers.is_empty(), "部分的に拾わない: {bad}");
        }
    }

    #[test]
    fn rulers_keep_their_shape_and_color() {
        let json =
            r##"{"editor.rulers":[80,{"column":100.4,"color":"#ff000080"},{"column":120}]}"##;
        let s = Settings::from_map(serde_json::from_str(json).unwrap());

        assert_eq!(
            s.editor_rulers,
            [
                Ruler::Column(80.0),
                Ruler::Styled {
                    column: 100.0,
                    color: Some("#ff000080".into())
                },
                Ruler::Styled {
                    column: 120.0,
                    color: None
                },
            ]
        );
        assert_eq!(
            s.to_map()["editor.rulers"],
            serde_json::json!([80.0, { "column": 100.0, "color": "#ff000080" }, { "column": 120.0 }])
        );
    }

    #[test]
    fn a_ruler_color_that_is_not_hex_is_dropped() {
        for bad in [
            "red",
            "#ff000",
            "#gggggg",
            "ff0000",
            "red, 0 0 0 9999px red",
            "#fff; x",
        ] {
            let json = serde_json::json!({ "editor.rulers": [{ "column": 80, "color": bad }] });
            let s = Settings::from_map(json.as_object().unwrap().clone());

            assert_eq!(
                s.editor_rulers,
                [Ruler::Styled {
                    column: 80.0,
                    color: None
                }],
                "{bad}"
            );
        }

        for good in ["#fff", "#ffff", "#A0b1C2", "#a0b1c2d3"] {
            let json = serde_json::json!({ "editor.rulers": [{ "column": 80, "color": good }] });
            let s = Settings::from_map(json.as_object().unwrap().clone());

            assert_eq!(
                s.editor_rulers,
                [Ruler::Styled {
                    column: 80.0,
                    color: Some(good.to_owned())
                }]
            );
        }
    }

    #[test]
    fn exclude_patterns_drop_the_blank_ones_and_are_capped() {
        let mut list: Vec<String> = (0..crate::glob::MAX_PATTERNS + 4)
            .map(|i| format!("d{i}"))
            .collect();
        list.insert(0, "  ".into());
        let json = serde_json::json!({ "explorer.exclude": list });

        let s = Settings::from_map(json.as_object().unwrap().clone());

        assert_eq!(s.explorer_exclude.len(), crate::glob::MAX_PATTERNS);
        assert_eq!(s.explorer_exclude[0], "d0", "空白だけの行は落ちる");
    }

    #[test]
    fn marp_themes_drop_the_blank_ones_and_are_capped() {
        let mut list: Vec<String> = (0..32 + 4)
            .map(|i| format!("C:\\themes\\{i}.css"))
            .collect();
        list.insert(0, "  ".into());
        list.insert(1, "a".repeat(1024 + 1));
        let json = serde_json::json!({ "marp.themes": list });

        let s = Settings::from_map(json.as_object().unwrap().clone());

        assert_eq!(s.marp_themes.len(), 32);
        assert_eq!(s.marp_themes[0], "C:\\themes\\0.css");
    }

    #[test]
    fn an_exclude_list_with_a_bad_element_falls_back_to_none() {
        let s =
            Settings::from_map(serde_json::from_str(r#"{"explorer.exclude":["dist",3]}"#).unwrap());

        assert!(s.explorer_exclude.is_empty(), "部分的に拾わない");
    }

    #[test]
    fn a_single_locale_string_is_read_as_a_list() {
        let s = Settings::from_map(
            serde_json::from_str(r#"{"editor.wordSegmenterLocales":"zh-CN"}"#).unwrap(),
        );

        assert_eq!(s.editor_word_segmenter_locales, vec!["zh-CN".to_owned()]);
    }

    #[test]
    fn locales_drop_malformed_tags_and_are_capped() {
        let mut list: Vec<String> = (0..8 + 2).map(|i| format!("x-{i}")).collect();
        list.insert(0, " ja ".into());
        list.insert(1, "ja;drop".into());
        list.insert(2, "a".repeat(35 + 1));
        let json = serde_json::json!({ "editor.wordSegmenterLocales": list });

        let s = Settings::from_map(json.as_object().unwrap().clone());

        assert_eq!(s.editor_word_segmenter_locales.len(), 8);
        assert_eq!(
            s.editor_word_segmenter_locales[0], "ja",
            "前後の空白は取り除く"
        );
        assert_eq!(
            s.editor_word_segmenter_locales[1], "x-0",
            "記号を含むものと長すぎるものは除外する"
        );
    }

    #[test]
    fn an_empty_locale_list_is_kept() {
        let s = Settings::from_map(
            serde_json::from_str(r#"{"editor.wordSegmenterLocales":[]}"#).unwrap(),
        );

        assert!(
            s.editor_word_segmenter_locales.is_empty(),
            "空は既定に戻さない（分割しない指定）"
        );
    }

    #[test]
    fn a_null_in_the_patch_removes_the_key() {
        let settings = Settings::from_map(
            serde_json::from_str(r#"{"theme":"dark","editor.tabSize":8,"my.experiment":1}"#)
                .unwrap(),
        );

        let patched = settings.patched(Map::from_iter([
            ("theme".to_string(), Value::Null),
            ("editor.tabSize".to_string(), Value::Null),
            ("my.experiment".to_string(), Value::Null),
        ]));

        assert_eq!(patched.theme, Theme::System, "消したキーは既定値に戻る");
        assert_eq!(patched.editor_tab_size, 2.0);
        assert!(patched.extra.is_empty());
    }
}
