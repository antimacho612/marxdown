use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

pub const KEY_THEME: &str = "theme";

pub const DEFAULT_THEME_ID: &str = "default";

pub const KEY_EDITOR_BRACKET_PAIR_COLORIZATION_ENABLED: &str =
    "editor.bracketPairColorization.enabled";
pub const KEY_EDITOR_CURSOR_BLINKING: &str = "editor.cursorBlinking";
pub const KEY_EDITOR_CURSOR_STYLE: &str = "editor.cursorStyle";
pub const KEY_EDITOR_CURSOR_SURROUNDING_LINES: &str = "editor.cursorSurroundingLines";
pub const KEY_EDITOR_FIND_SHOW_MATCHES_IN_SCROLLBAR: &str = "editor.find.showMatchesInScrollbar";
pub const KEY_EDITOR_FONT_FAMILY: &str = "editor.fontFamily";
pub const KEY_EDITOR_FONT_LIGATURES: &str = "editor.fontLigatures";
pub const KEY_EDITOR_FONT_SIZE: &str = "editor.fontSize";
pub const KEY_EDITOR_GUIDES_INDENTATION: &str = "editor.guides.indentation";
pub const KEY_EDITOR_INSERT_SPACES: &str = "editor.insertSpaces";
pub const KEY_EDITOR_LETTER_SPACING: &str = "editor.letterSpacing";
pub const KEY_EDITOR_LINE_HEIGHT: &str = "editor.lineHeight";
pub const KEY_EDITOR_LINE_NUMBERS: &str = "editor.lineNumbers";
pub const KEY_EDITOR_MINIMAP_ENABLED: &str = "editor.minimap.enabled";
pub const KEY_EDITOR_PADDING_TOP: &str = "editor.padding.top";
pub const KEY_EDITOR_PASTE_IMAGE_DIRECTORY: &str = "editor.pasteImage.directory";
pub const KEY_EDITOR_RENDER_CONTROL_CHARACTERS: &str = "editor.renderControlCharacters";
pub const KEY_EDITOR_RENDER_LINE_HIGHLIGHT: &str = "editor.renderLineHighlight";
pub const KEY_EDITOR_RENDER_WHITESPACE: &str = "editor.renderWhitespace";
pub const KEY_EDITOR_RULERS: &str = "editor.rulers";
pub const KEY_EDITOR_SCROLL_BEYOND_LAST_LINE: &str = "editor.scrollBeyondLastLine";
pub const KEY_EDITOR_STICKY_SCROLL_ENABLED: &str = "editor.stickyScroll.enabled";
pub const KEY_EDITOR_THEME: &str = "editor.theme";
pub const KEY_EDITOR_TAB_SIZE: &str = "editor.tabSize";
pub const KEY_EDITOR_WORD_SEGMENTER_LOCALES: &str = "editor.wordSegmenterLocales";
pub const KEY_EDITOR_WORD_SEPARATORS: &str = "editor.wordSeparators";
pub const KEY_EDITOR_WORD_WRAP: &str = "editor.wordWrap";
pub const KEY_EDITOR_WORD_WRAP_COLUMN: &str = "editor.wordWrapColumn";
pub const KEY_EDITOR_WORD_WRAP_INDICATOR: &str = "editor.wordWrapIndicator";
pub const KEY_EDITOR_WRAPPING_INDENT: &str = "editor.wrappingIndent";

pub const KEY_EXPLORER_EXCLUDE: &str = "explorer.exclude";
pub const KEY_EXPLORER_TEMPORARY_TAB: &str = "explorer.temporaryTab";

pub const KEY_MARKDOWN_ABBREVIATIONS: &str = "markdown.abbreviations";
pub const KEY_MARKDOWN_DEFINITION_LISTS: &str = "markdown.definitionLists";
pub const KEY_MARKDOWN_INSERTIONS: &str = "markdown.insertions";
pub const KEY_MARKDOWN_MARKS: &str = "markdown.marks";
pub const KEY_MARKDOWN_MULTILINE_TABLES: &str = "markdown.multilineTables";
pub const KEY_MARKDOWN_SUBSCRIPT: &str = "markdown.subscript";
pub const KEY_MARKDOWN_SUPERSCRIPT: &str = "markdown.superscript";

pub const KEY_MARP_THEMES: &str = "marp.themes";

pub const KEY_OUTLINE_MAX_DEPTH: &str = "outline.maxDepth";

pub const KEY_PREVIEW_CODE_FONT_FAMILY: &str = "preview.codeFontFamily";
pub const KEY_PREVIEW_FONT_FAMILY: &str = "preview.fontFamily";
pub const KEY_PREVIEW_FONT_SIZE: &str = "preview.fontSize";
pub const KEY_PREVIEW_FRONT_MATTER: &str = "preview.frontMatter";
pub const KEY_PREVIEW_LINE_HEIGHT: &str = "preview.lineHeight";
pub const KEY_PREVIEW_MAX_WIDTH: &str = "preview.maxWidth";
pub const KEY_PREVIEW_SOFT_BREAK: &str = "preview.softBreak";
pub const KEY_PREVIEW_TABLE_STYLE: &str = "preview.tableStyle";
pub const KEY_PREVIEW_THEME: &str = "preview.theme";

pub const KEY_UI_LANGUAGE: &str = "ui.language";

pub const KEY_UPDATE_AUTO_CHECK: &str = "update.autoCheck";

pub const KEY_WINDOW_CLOSE_TO_TRAY: &str = "window.closeToTray";
pub const KEY_WINDOW_LAUNCH_AT_LOGIN: &str = "window.launchAtLogin";

pub const DEFAULT_FONT_SIZE: f64 = 16.0;
pub const DEFAULT_LINE_HEIGHT: f64 = 1.75;
pub const DEFAULT_MAX_WIDTH: f64 = 72.0;

pub const DEFAULT_EDITOR_FONT_SIZE: f64 = 14.0;
pub const DEFAULT_EDITOR_LINE_HEIGHT: f64 = 1.6;
pub const DEFAULT_EDITOR_PADDING_TOP: f64 = 12.0;
pub const DEFAULT_EDITOR_TAB_SIZE: f64 = 2.0;
pub const DEFAULT_EDITOR_PASTE_IMAGE_DIRECTORY: &str = "${documentFileName}.assets";
pub const DEFAULT_EDITOR_WORD_SEPARATORS: &str = r#"`~!@#$%^&*()-=+[{]}\|;:'",.<>/?"#;
pub const DEFAULT_EDITOR_WORD_WRAP_COLUMN: f64 = 80.0;
/// NOTE: 空のままでは、日本語の文が句読点か空白まで 1 語として扱われる。
pub const DEFAULT_EDITOR_WORD_SEGMENTER_LOCALE: &str = "ja";

pub const DEFAULT_OUTLINE_MAX_DEPTH: f64 = 6.0;

const FONT_SIZE_RANGE: (f64, f64) = (8.0, 72.0);
const LINE_HEIGHT_RANGE: (f64, f64) = (1.0, 3.0);
const MAX_WIDTH_RANGE: (f64, f64) = (20.0, 200.0);
const LETTER_SPACING_RANGE: (f64, f64) = (-2.0, 10.0);
const TAB_SIZE_RANGE: (f64, f64) = (1.0, 8.0);
const WORD_WRAP_COLUMN_RANGE: (f64, f64) = (20.0, 500.0);
const CURSOR_SURROUNDING_LINES_RANGE: (f64, f64) = (0.0, 30.0);
const PADDING_TOP_RANGE: (f64, f64) = (0.0, 100.0);
const RULER_RANGE: (f64, f64) = (1.0, 500.0);
const OUTLINE_MAX_DEPTH_RANGE: (f64, f64) = (1.0, 6.0);

const RULERS_MAX: usize = 8;

/// 長さは BCP 47 の実装が最低限扱うべき値（RFC 5646 §4.4.1）に合わせる。
const WORD_SEGMENTER_LOCALES_MAX: usize = 8;
const LOCALE_TAG_MAX_LEN: usize = 35;

const EXCLUDE_MAX: usize = crate::glob::MAX_PATTERNS;

const MARP_THEMES_MAX: usize = 32;
const MARP_THEME_PATH_MAX_LEN: usize = 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum UiLanguage {
    #[default]
    Auto,
    Ja,
    En,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum TableStyle {
    #[default]
    Lines,
    Grid,
    Zebra,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum FrontMatterStyle {
    #[default]
    Table,
    Code,
    Hidden,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum WordWrap {
    Off,
    #[default]
    On,
    WordWrapColumn,
    Bounded,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub enum WrappingIndent {
    None,
    #[default]
    Same,
    Indent,
    DeepIndent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum LineNumbers {
    Off,
    #[default]
    On,
    Relative,
    Interval,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum RenderWhitespace {
    #[default]
    None,
    Boundary,
    Selection,
    Trailing,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum RenderLineHighlight {
    None,
    Gutter,
    #[default]
    Line,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "kebab-case")]
pub enum CursorStyle {
    #[default]
    Line,
    Block,
    Underline,
    LineThin,
    BlockOutline,
    UnderlineThin,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
#[serde(rename_all = "lowercase")]
pub enum CursorBlinking {
    #[default]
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

#[derive(Debug, Clone, PartialEq, Serialize)]
#[cfg_attr(test, derive(ts_rs::TS))]
pub struct Settings {
    #[serde(rename = "theme")]
    pub theme: Theme,

    #[serde(rename = "editor.bracketPairColorization.enabled")]
    pub editor_bracket_pair_colorization_enabled: bool,
    #[serde(rename = "editor.cursorBlinking")]
    pub editor_cursor_blinking: CursorBlinking,
    #[serde(rename = "editor.cursorStyle")]
    pub editor_cursor_style: CursorStyle,
    #[serde(rename = "editor.cursorSurroundingLines")]
    pub editor_cursor_surrounding_lines: f64,
    #[serde(rename = "editor.find.showMatchesInScrollbar")]
    pub editor_find_show_matches_in_scrollbar: bool,
    #[serde(rename = "editor.fontFamily")]
    pub editor_font_family: String,
    #[serde(rename = "editor.fontLigatures")]
    pub editor_font_ligatures: bool,
    #[serde(rename = "editor.fontSize")]
    pub editor_font_size: f64,
    #[serde(rename = "editor.guides.indentation")]
    pub editor_guides_indentation: bool,
    #[serde(rename = "editor.insertSpaces")]
    pub editor_insert_spaces: bool,
    #[serde(rename = "editor.letterSpacing")]
    pub editor_letter_spacing: f64,
    #[serde(rename = "editor.lineHeight")]
    pub editor_line_height: f64,
    #[serde(rename = "editor.lineNumbers")]
    pub editor_line_numbers: LineNumbers,
    #[serde(rename = "editor.minimap.enabled")]
    pub editor_minimap_enabled: bool,
    #[serde(rename = "editor.padding.top")]
    pub editor_padding_top: f64,
    #[serde(rename = "editor.pasteImage.directory")]
    pub editor_paste_image_directory: String,
    #[serde(rename = "editor.renderControlCharacters")]
    pub editor_render_control_characters: bool,
    #[serde(rename = "editor.renderLineHighlight")]
    pub editor_render_line_highlight: RenderLineHighlight,
    #[serde(rename = "editor.renderWhitespace")]
    pub editor_render_whitespace: RenderWhitespace,
    #[serde(rename = "editor.rulers")]
    pub editor_rulers: Vec<Ruler>,
    #[serde(rename = "editor.scrollBeyondLastLine")]
    pub editor_scroll_beyond_last_line: bool,
    #[serde(rename = "editor.stickyScroll.enabled")]
    pub editor_sticky_scroll_enabled: bool,
    /// 選択肢に `themes/` のファイルを含み、存在を判定できないため、文字列で持つ（ADR-0014）。
    #[serde(rename = "editor.theme")]
    pub editor_theme: String,
    #[serde(rename = "editor.tabSize")]
    pub editor_tab_size: f64,
    #[serde(rename = "editor.wordSegmenterLocales")]
    pub editor_word_segmenter_locales: Vec<String>,
    #[serde(rename = "editor.wordSeparators")]
    pub editor_word_separators: String,
    #[serde(rename = "editor.wordWrap")]
    pub editor_word_wrap: WordWrap,
    #[serde(rename = "editor.wordWrapColumn")]
    pub editor_word_wrap_column: f64,
    #[serde(rename = "editor.wordWrapIndicator")]
    pub editor_word_wrap_indicator: bool,
    #[serde(rename = "editor.wrappingIndent")]
    pub editor_wrapping_indent: WrappingIndent,

    #[serde(rename = "explorer.exclude")]
    pub explorer_exclude: Vec<String>,
    #[serde(rename = "explorer.temporaryTab")]
    pub explorer_temporary_tab: bool,

    #[serde(rename = "markdown.abbreviations")]
    pub markdown_abbreviations: bool,
    #[serde(rename = "markdown.definitionLists")]
    pub markdown_definition_lists: bool,
    #[serde(rename = "markdown.insertions")]
    pub markdown_insertions: bool,
    #[serde(rename = "markdown.marks")]
    pub markdown_marks: bool,
    #[serde(rename = "markdown.multilineTables")]
    pub markdown_multiline_tables: bool,
    #[serde(rename = "markdown.subscript")]
    pub markdown_subscript: bool,
    #[serde(rename = "markdown.superscript")]
    pub markdown_superscript: bool,

    #[serde(rename = "marp.themes")]
    pub marp_themes: Vec<String>,

    #[serde(rename = "outline.maxDepth")]
    pub outline_max_depth: f64,

    #[serde(rename = "preview.codeFontFamily")]
    pub preview_code_font_family: String,
    #[serde(rename = "preview.fontFamily")]
    pub preview_font_family: String,
    #[serde(rename = "preview.fontSize")]
    pub preview_font_size: f64,
    #[serde(rename = "preview.frontMatter")]
    pub preview_front_matter: FrontMatterStyle,
    #[serde(rename = "preview.lineHeight")]
    pub preview_line_height: f64,
    /// 単位は `ch`。
    #[serde(rename = "preview.maxWidth")]
    pub preview_max_width: f64,
    #[serde(rename = "preview.softBreak")]
    pub preview_soft_break: bool,
    #[serde(rename = "preview.tableStyle")]
    pub preview_table_style: TableStyle,
    #[serde(rename = "preview.theme")]
    pub preview_theme: String,

    #[serde(rename = "ui.language")]
    pub ui_language: UiLanguage,

    #[serde(rename = "update.autoCheck")]
    pub update_auto_check: bool,

    #[serde(rename = "window.closeToTray")]
    pub window_close_to_tray: bool,

    #[serde(rename = "window.launchAtLogin")]
    pub window_launch_at_login: bool,

    #[serde(flatten)]
    #[cfg_attr(test, ts(skip))]
    pub extra: Map<String, Value>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: Theme::default(),

            editor_bracket_pair_colorization_enabled: false,
            editor_cursor_blinking: CursorBlinking::default(),
            editor_cursor_style: CursorStyle::default(),
            editor_cursor_surrounding_lines: 0.0,
            editor_find_show_matches_in_scrollbar: true,
            editor_font_family: String::new(),
            editor_font_ligatures: true,
            editor_font_size: DEFAULT_EDITOR_FONT_SIZE,
            editor_guides_indentation: true,
            editor_insert_spaces: true,
            editor_letter_spacing: 0.0,
            editor_line_height: DEFAULT_EDITOR_LINE_HEIGHT,
            editor_line_numbers: LineNumbers::default(),
            editor_minimap_enabled: false,
            editor_padding_top: DEFAULT_EDITOR_PADDING_TOP,
            editor_paste_image_directory: DEFAULT_EDITOR_PASTE_IMAGE_DIRECTORY.to_owned(),
            editor_render_control_characters: true,
            editor_render_line_highlight: RenderLineHighlight::default(),
            editor_render_whitespace: RenderWhitespace::default(),
            editor_rulers: Vec::new(),
            editor_scroll_beyond_last_line: true,
            editor_sticky_scroll_enabled: true,
            editor_theme: DEFAULT_THEME_ID.to_owned(),
            editor_tab_size: DEFAULT_EDITOR_TAB_SIZE,
            editor_word_segmenter_locales: vec![DEFAULT_EDITOR_WORD_SEGMENTER_LOCALE.to_owned()],
            editor_word_separators: DEFAULT_EDITOR_WORD_SEPARATORS.to_owned(),
            editor_word_wrap: WordWrap::default(),
            editor_word_wrap_column: DEFAULT_EDITOR_WORD_WRAP_COLUMN,
            editor_word_wrap_indicator: false,
            editor_wrapping_indent: WrappingIndent::default(),

            explorer_exclude: Vec::new(),
            explorer_temporary_tab: true,

            markdown_abbreviations: false,
            markdown_definition_lists: false,
            markdown_insertions: false,
            markdown_marks: false,
            markdown_multiline_tables: false,
            markdown_subscript: false,
            markdown_superscript: false,

            marp_themes: Vec::new(),

            outline_max_depth: DEFAULT_OUTLINE_MAX_DEPTH,

            // NOTE: 具体的なフォント名を書くと、そのフォントが無い環境で `tokens.css` の混植スタックが無効になる。
            preview_code_font_family: String::new(),
            preview_font_family: String::new(),
            preview_font_size: DEFAULT_FONT_SIZE,
            preview_front_matter: FrontMatterStyle::default(),
            preview_line_height: DEFAULT_LINE_HEIGHT,
            preview_max_width: DEFAULT_MAX_WIDTH,
            preview_soft_break: false,
            preview_table_style: TableStyle::default(),
            preview_theme: DEFAULT_THEME_ID.to_owned(),

            ui_language: UiLanguage::default(),

            update_auto_check: true,

            window_close_to_tray: true,
            window_launch_at_login: false,

            extra: Map::new(),
        }
    }
}

impl Settings {
    pub(super) fn from_map(mut map: Map<String, Value>) -> Self {
        let d = Self::default();
        Self {
            theme: take(&mut map, KEY_THEME).unwrap_or(d.theme),

            editor_bracket_pair_colorization_enabled: take(
                &mut map,
                KEY_EDITOR_BRACKET_PAIR_COLORIZATION_ENABLED,
            )
            .unwrap_or(d.editor_bracket_pair_colorization_enabled),
            editor_cursor_blinking: take(&mut map, KEY_EDITOR_CURSOR_BLINKING)
                .unwrap_or(d.editor_cursor_blinking),
            editor_cursor_style: take(&mut map, KEY_EDITOR_CURSOR_STYLE)
                .unwrap_or(d.editor_cursor_style),
            editor_cursor_surrounding_lines: take_int(
                &mut map,
                KEY_EDITOR_CURSOR_SURROUNDING_LINES,
                CURSOR_SURROUNDING_LINES_RANGE,
            )
            .unwrap_or(d.editor_cursor_surrounding_lines),
            editor_find_show_matches_in_scrollbar: take(
                &mut map,
                KEY_EDITOR_FIND_SHOW_MATCHES_IN_SCROLLBAR,
            )
            .unwrap_or(d.editor_find_show_matches_in_scrollbar),
            editor_font_family: take(&mut map, KEY_EDITOR_FONT_FAMILY)
                .unwrap_or(d.editor_font_family),
            editor_font_ligatures: take(&mut map, KEY_EDITOR_FONT_LIGATURES)
                .unwrap_or(d.editor_font_ligatures),
            editor_font_size: take_number(&mut map, KEY_EDITOR_FONT_SIZE, FONT_SIZE_RANGE)
                .unwrap_or(d.editor_font_size),
            editor_guides_indentation: take(&mut map, KEY_EDITOR_GUIDES_INDENTATION)
                .unwrap_or(d.editor_guides_indentation),
            editor_insert_spaces: take(&mut map, KEY_EDITOR_INSERT_SPACES)
                .unwrap_or(d.editor_insert_spaces),
            editor_letter_spacing: take_number(
                &mut map,
                KEY_EDITOR_LETTER_SPACING,
                LETTER_SPACING_RANGE,
            )
            .unwrap_or(d.editor_letter_spacing),
            editor_line_height: take_number(&mut map, KEY_EDITOR_LINE_HEIGHT, LINE_HEIGHT_RANGE)
                .unwrap_or(d.editor_line_height),
            editor_line_numbers: take(&mut map, KEY_EDITOR_LINE_NUMBERS)
                .unwrap_or(d.editor_line_numbers),
            editor_minimap_enabled: take(&mut map, KEY_EDITOR_MINIMAP_ENABLED)
                .unwrap_or(d.editor_minimap_enabled),
            editor_padding_top: take_int(&mut map, KEY_EDITOR_PADDING_TOP, PADDING_TOP_RANGE)
                .unwrap_or(d.editor_padding_top),
            editor_paste_image_directory: take(&mut map, KEY_EDITOR_PASTE_IMAGE_DIRECTORY)
                .unwrap_or(d.editor_paste_image_directory),
            editor_render_control_characters: take(&mut map, KEY_EDITOR_RENDER_CONTROL_CHARACTERS)
                .unwrap_or(d.editor_render_control_characters),
            editor_render_line_highlight: take(&mut map, KEY_EDITOR_RENDER_LINE_HIGHLIGHT)
                .unwrap_or(d.editor_render_line_highlight),
            editor_render_whitespace: take(&mut map, KEY_EDITOR_RENDER_WHITESPACE)
                .unwrap_or(d.editor_render_whitespace),
            editor_rulers: take_rulers(&mut map).unwrap_or(d.editor_rulers),
            editor_scroll_beyond_last_line: take(&mut map, KEY_EDITOR_SCROLL_BEYOND_LAST_LINE)
                .unwrap_or(d.editor_scroll_beyond_last_line),
            editor_sticky_scroll_enabled: take(&mut map, KEY_EDITOR_STICKY_SCROLL_ENABLED)
                .unwrap_or(d.editor_sticky_scroll_enabled),
            editor_theme: take_theme_id(&mut map, KEY_EDITOR_THEME).unwrap_or(d.editor_theme),
            editor_tab_size: take_int(&mut map, KEY_EDITOR_TAB_SIZE, TAB_SIZE_RANGE)
                .unwrap_or(d.editor_tab_size),
            editor_word_segmenter_locales: take_word_segmenter_locales(&mut map)
                .unwrap_or(d.editor_word_segmenter_locales),
            editor_word_separators: take(&mut map, KEY_EDITOR_WORD_SEPARATORS)
                .unwrap_or(d.editor_word_separators),
            editor_word_wrap: take(&mut map, KEY_EDITOR_WORD_WRAP).unwrap_or(d.editor_word_wrap),
            editor_word_wrap_column: take_int(
                &mut map,
                KEY_EDITOR_WORD_WRAP_COLUMN,
                WORD_WRAP_COLUMN_RANGE,
            )
            .unwrap_or(d.editor_word_wrap_column),
            editor_word_wrap_indicator: take(&mut map, KEY_EDITOR_WORD_WRAP_INDICATOR)
                .unwrap_or(d.editor_word_wrap_indicator),
            editor_wrapping_indent: take(&mut map, KEY_EDITOR_WRAPPING_INDENT)
                .unwrap_or(d.editor_wrapping_indent),

            explorer_exclude: take_exclude(&mut map).unwrap_or(d.explorer_exclude),
            explorer_temporary_tab: take(&mut map, KEY_EXPLORER_TEMPORARY_TAB)
                .unwrap_or(d.explorer_temporary_tab),

            markdown_abbreviations: take(&mut map, KEY_MARKDOWN_ABBREVIATIONS)
                .unwrap_or(d.markdown_abbreviations),
            markdown_definition_lists: take(&mut map, KEY_MARKDOWN_DEFINITION_LISTS)
                .unwrap_or(d.markdown_definition_lists),
            markdown_insertions: take(&mut map, KEY_MARKDOWN_INSERTIONS)
                .unwrap_or(d.markdown_insertions),
            markdown_marks: take(&mut map, KEY_MARKDOWN_MARKS).unwrap_or(d.markdown_marks),
            markdown_multiline_tables: take(&mut map, KEY_MARKDOWN_MULTILINE_TABLES)
                .unwrap_or(d.markdown_multiline_tables),
            markdown_subscript: take(&mut map, KEY_MARKDOWN_SUBSCRIPT)
                .unwrap_or(d.markdown_subscript),
            markdown_superscript: take(&mut map, KEY_MARKDOWN_SUPERSCRIPT)
                .unwrap_or(d.markdown_superscript),

            marp_themes: take_marp_themes(&mut map).unwrap_or(d.marp_themes),

            outline_max_depth: take_int(&mut map, KEY_OUTLINE_MAX_DEPTH, OUTLINE_MAX_DEPTH_RANGE)
                .unwrap_or(d.outline_max_depth),

            preview_code_font_family: take(&mut map, KEY_PREVIEW_CODE_FONT_FAMILY)
                .unwrap_or(d.preview_code_font_family),
            preview_font_family: take(&mut map, KEY_PREVIEW_FONT_FAMILY)
                .unwrap_or(d.preview_font_family),
            preview_font_size: take_number(&mut map, KEY_PREVIEW_FONT_SIZE, FONT_SIZE_RANGE)
                .unwrap_or(d.preview_font_size),
            preview_front_matter: take(&mut map, KEY_PREVIEW_FRONT_MATTER)
                .unwrap_or(d.preview_front_matter),
            preview_line_height: take_number(&mut map, KEY_PREVIEW_LINE_HEIGHT, LINE_HEIGHT_RANGE)
                .unwrap_or(d.preview_line_height),
            preview_max_width: take_number(&mut map, KEY_PREVIEW_MAX_WIDTH, MAX_WIDTH_RANGE)
                .unwrap_or(d.preview_max_width),
            preview_soft_break: take(&mut map, KEY_PREVIEW_SOFT_BREAK)
                .unwrap_or(d.preview_soft_break),
            preview_table_style: take(&mut map, KEY_PREVIEW_TABLE_STYLE)
                .unwrap_or(d.preview_table_style),
            preview_theme: take_theme_id(&mut map, KEY_PREVIEW_THEME).unwrap_or(d.preview_theme),

            ui_language: take(&mut map, KEY_UI_LANGUAGE).unwrap_or(d.ui_language),

            update_auto_check: take(&mut map, KEY_UPDATE_AUTO_CHECK).unwrap_or(d.update_auto_check),

            window_close_to_tray: take(&mut map, KEY_WINDOW_CLOSE_TO_TRAY)
                .unwrap_or(d.window_close_to_tray),
            window_launch_at_login: take(&mut map, KEY_WINDOW_LAUNCH_AT_LOGIN)
                .unwrap_or(d.window_launch_at_login),

            extra: map,
        }
    }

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

fn take<T: serde::de::DeserializeOwned>(map: &mut Map<String, Value>, key: &str) -> Option<T> {
    serde_json::from_value(map.remove(key)?).ok()
}

fn take_number(map: &mut Map<String, Value>, key: &str, range: (f64, f64)) -> Option<f64> {
    let value: f64 = take(map, key)?;
    value.is_finite().then(|| value.clamp(range.0, range.1))
}

fn take_int(map: &mut Map<String, Value>, key: &str, range: (f64, f64)) -> Option<f64> {
    take_number(map, key, range).map(f64::round)
}

/// 打ち間違いと未適用を利用者が区別できるよう、知らない値も保持する（ADR-0014）。
fn take_theme_id(map: &mut Map<String, Value>, key: &str) -> Option<String> {
    let value: String = take(map, key)?;
    let ok = !value.is_empty()
        && value.len() <= 64
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    ok.then_some(value)
}

fn take_rulers(map: &mut Map<String, Value>) -> Option<Vec<Ruler>> {
    let values: Vec<Ruler> = take(map, KEY_EDITOR_RULERS)?;
    Some(
        values
            .into_iter()
            .filter_map(sanitize_ruler)
            .take(RULERS_MAX)
            .collect(),
    )
}

fn sanitize_ruler(ruler: Ruler) -> Option<Ruler> {
    let clamp = |v: f64| {
        v.is_finite()
            .then(|| v.clamp(RULER_RANGE.0, RULER_RANGE.1).round())
    };
    match ruler {
        Ruler::Column(column) => clamp(column).map(Ruler::Column),
        Ruler::Styled { column, color } => Some(Ruler::Styled {
            column: clamp(column)?,
            color: color.filter(|c| is_hex_color(c)),
        }),
    }
}

/// NOTE: Monaco は色を検証せずに `box-shadow` へ埋め込むため、任意の文字列を通すと編集面を塗りつぶせる。
fn is_hex_color(value: &str) -> bool {
    value.strip_prefix('#').is_some_and(|hex| {
        matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit())
    })
}

fn take_word_segmenter_locales(map: &mut Map<String, Value>) -> Option<Vec<String>> {
    let values: Vec<String> = match map.remove(KEY_EDITOR_WORD_SEGMENTER_LOCALES)? {
        Value::String(one) => vec![one],
        other => serde_json::from_value(other).ok()?,
    };
    Some(
        values
            .into_iter()
            .map(|v| v.trim().to_owned())
            .filter(|v| {
                !v.is_empty()
                    && v.len() <= LOCALE_TAG_MAX_LEN
                    && v.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            })
            .take(WORD_SEGMENTER_LOCALES_MAX)
            .collect(),
    )
}

fn take_exclude(map: &mut Map<String, Value>) -> Option<Vec<String>> {
    let values: Vec<String> = take(map, KEY_EXPLORER_EXCLUDE)?;
    Some(
        values
            .into_iter()
            .filter(|v| !v.trim().is_empty())
            .take(EXCLUDE_MAX)
            .collect(),
    )
}

fn take_marp_themes(map: &mut Map<String, Value>) -> Option<Vec<String>> {
    let values: Vec<String> = take(map, KEY_MARP_THEMES)?;
    Some(
        values
            .into_iter()
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty() && v.chars().count() <= MARP_THEME_PATH_MAX_LEN)
            .take(MARP_THEMES_MAX)
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_defaults_match_the_frontend_table() {
        let path =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/settings-default.json");
        let actual = serde_json::to_value(Settings::default()).unwrap();

        if std::env::var_os("UPDATE_SETTINGS_FIXTURE").is_some() {
            std::fs::write(
                &path,
                format!("{}\n", serde_json::to_string_pretty(&actual).unwrap()),
            )
            .unwrap();
            return;
        }

        let expected: Value =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(actual, expected, "{}", path.display());
    }

    #[test]
    fn missing_keys_fall_back_to_defaults() {
        let s = Settings::from_map(serde_json::from_str(r#"{"theme":"dark"}"#).unwrap());

        assert_eq!(s.theme, Theme::Dark);
        assert_eq!(s.preview_font_size, DEFAULT_FONT_SIZE);
        assert_eq!(s.editor_font_size, DEFAULT_EDITOR_FONT_SIZE);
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

        assert_eq!(s.editor_tab_size, DEFAULT_EDITOR_TAB_SIZE, "キー単位で倒す");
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
        assert_eq!(map[KEY_EDITOR_CURSOR_STYLE], Value::from("block-outline"));
        assert_eq!(map[KEY_EDITOR_WORD_WRAP], Value::from("bounded"));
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
        assert_eq!(s.to_map()[KEY_PREVIEW_THEME], Value::from("my-own-theme"));
        assert_eq!(s.editor_theme, "another");
        assert_eq!(s.to_map()[KEY_EDITOR_THEME], Value::from("another"));
    }

    #[test]
    fn a_theme_that_could_escape_the_selector_falls_back() {
        for bad in ["dark';}html{display:none}", "", "a b", "../../etc"] {
            for key in [KEY_PREVIEW_THEME, KEY_EDITOR_THEME] {
                let mut map = Map::new();
                map.insert(key.to_owned(), Value::from(bad));
                map.insert(KEY_THEME.to_owned(), Value::from("dark"));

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

        assert_eq!(s.preview_font_size, FONT_SIZE_RANGE.0);
        assert_eq!(s.preview_max_width, MAX_WIDTH_RANGE.1);
        assert_eq!(s.editor_tab_size, TAB_SIZE_RANGE.1);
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
            s.to_map()[KEY_EDITOR_RULERS],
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
            let json = serde_json::json!({ KEY_EDITOR_RULERS: [{ "column": 80, "color": bad }] });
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
            assert!(is_hex_color(good), "{good}");
        }
    }

    #[test]
    fn exclude_patterns_drop_the_blank_ones_and_are_capped() {
        let mut list: Vec<String> = (0..EXCLUDE_MAX + 4).map(|i| format!("d{i}")).collect();
        list.insert(0, "  ".into());
        let json = serde_json::json!({ KEY_EXPLORER_EXCLUDE: list });

        let s = Settings::from_map(json.as_object().unwrap().clone());

        assert_eq!(s.explorer_exclude.len(), EXCLUDE_MAX);
        assert_eq!(s.explorer_exclude[0], "d0", "空白だけの行は落ちる");
    }

    #[test]
    fn marp_themes_drop_the_blank_ones_and_are_capped() {
        let mut list: Vec<String> = (0..MARP_THEMES_MAX + 4)
            .map(|i| format!("C:\\themes\\{i}.css"))
            .collect();
        list.insert(0, "  ".into());
        list.insert(1, "a".repeat(MARP_THEME_PATH_MAX_LEN + 1));
        let json = serde_json::json!({ KEY_MARP_THEMES: list });

        let s = Settings::from_map(json.as_object().unwrap().clone());

        assert_eq!(s.marp_themes.len(), MARP_THEMES_MAX);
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
        let mut list: Vec<String> = (0..WORD_SEGMENTER_LOCALES_MAX + 2)
            .map(|i| format!("x-{i}"))
            .collect();
        list.insert(0, " ja ".into());
        list.insert(1, "ja;drop".into());
        list.insert(2, "a".repeat(LOCALE_TAG_MAX_LEN + 1));
        let json = serde_json::json!({ KEY_EDITOR_WORD_SEGMENTER_LOCALES: list });

        let s = Settings::from_map(json.as_object().unwrap().clone());

        assert_eq!(
            s.editor_word_segmenter_locales.len(),
            WORD_SEGMENTER_LOCALES_MAX
        );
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
            (KEY_THEME.to_string(), Value::Null),
            (KEY_EDITOR_TAB_SIZE.to_string(), Value::Null),
            ("my.experiment".to_string(), Value::Null),
        ]));

        assert_eq!(patched.theme, Theme::System, "消したキーは既定値に戻る");
        assert_eq!(patched.editor_tab_size, DEFAULT_EDITOR_TAB_SIZE);
        assert!(patched.extra.is_empty());
    }
}
