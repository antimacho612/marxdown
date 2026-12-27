// `cargo test` が Rust の定義から生成する。手で変更しない。

export type AppInfo = { version: string, os: string, webview: string | null, };

export type Bootstrap = { version: number, platform: OsPlatform, role: WindowRole,
/**
 * 初期化スクリプトに大きな本文を載せないため、ID だけを渡す（ADR-0016 §3.4）。
 */
transfer: number | null, document: BootstrapDocument | null, documentError: BootstrapError | null, mode: ViewMode | null, benchInput: boolean, trace: TraceConfig | null, pendingPaths: Array<string>, workspaceRoot: string | null, unknownArgs: Array<string>, session: Array<string>, sessionActive: number, recent: Array<RecentEntry>, zoom: number, panes: Panes, split: number, settings: Settings, settingsError: SettingsProblem | null,
/**
 * 初回フレームに間に合わせるため、選択中の 1 枚だけを載せる。
 */
previewTheme: UserTheme | null, };

export type BootstrapDocument = { 
/**
 * 256KB を超えるファイルには無い。
 */
content: string | null, path: string, eol: Eol, bom: boolean, encoding: Encoding, mtimeMs: number, size: number, readonly: boolean, };

export type BootstrapError = { path: string, kind: ErrorKind, message: string, };

/**
 * フロントからパスを受け取ると任意のファイルを開く経路になるため、列挙で渡す（ADR-0006）。
 */
export type BundledFile = "license" | "thirdPartyNotices";

export type CoreError = { kind: ErrorKind, message: string,
/**
 * symlink を解決した後のパス。
 */
path: string | null, };

export type CursorBlinking = "blink" | "smooth" | "phase" | "expand" | "solid";

export type CursorStyle = "line" | "block" | "underline" | "line-thin" | "block-outline" | "underline-thin";

export type DirEntry = { name: string, path: string, dir: boolean, };

export type DirTree = { name: string, nodes: Array<TreeNode>, truncated: boolean, };

export type DiscardChoice = "save" | "discard" | "cancel";

export type DocumentMeta = { path: string, eol: Eol, bom: boolean, encoding: Encoding, mtimeMs: number, size: number, readonly: boolean, };

export type DocumentPayload = { content: string, path: string, eol: Eol, bom: boolean, encoding: Encoding, mtimeMs: number, size: number, readonly: boolean, };

export type Encoding = "utf8" | "utf16-le" | "utf16-be" | "shift-jis" | "euc-jp";

export type EntriesMoved = { moves: Array<Moved>, recent: Array<RecentEntry>, };

export type EntriesRemoved = { paths: Array<string>, recent: Array<RecentEntry>, };

export type Eol = "lf" | "crlf";

export type ErrorKind = "not-found" | "permission-denied" | "out-of-scope" | "too-large" | "binary" | "conflict" | "already-exists" | "invalid-argument" | "settings-broken" | "io";

export type FileChange = { path: string, mtimeMs: number, kind: FileChangeKind, };

export type FileChangeKind = "modified" | "removed";

export type FileList = { files: Array<string>, truncated: boolean, };

export type FrontMatterStyle = "table" | "code" | "hidden";

export type GhostColors = { background: [number, number, number], foreground: [number, number, number], border: [number, number, number], };

export type InstallRefusal = "dirty" | "up-to-date";

export type LineNumbers = "off" | "on" | "relative" | "interval";

export type MarpTheme = { path: string, css: string, };

export type MarpThemeProblem = { path: string, kind: MarpThemeProblemKind, };

export type MarpThemeProblemKind = "not-absolute" | "missing" | "not-css" | "too-large" | "too-many" | "unreadable";

export type MarpThemes = { themes: Array<MarpTheme>, problems: Array<MarpThemeProblem>, };

export type Moved = { from: string, to: string, };

export type OpenRequest = { requestId: number, paths: Array<string>, mode: ViewMode | null, trace: boolean, };

export type OsPlatform = "windows" | "macos" | "linux";

export type PaneState = { open: boolean, width: number, };

export type Panes = { left: PaneState, right: PaneState, };

export type Position = { x: number, y: number, };

export type RecentEntry = { path: string, openedAtMs: number, };

export type RenderLineHighlight = "none" | "gutter" | "line" | "all";

export type RenderWhitespace = "none" | "boundary" | "selection" | "trailing" | "all";

export type Ruler = number | { column: number, color?: string, };

export type SaveResult = { "status": "saved", mtimeMs: number, size: number, } | { "status": "conflict", diskMtimeMs: number, };

export type Settings = { theme: Theme,
"editor.bracketPairColorization.enabled": boolean,
"editor.cursorBlinking": CursorBlinking,
"editor.cursorStyle": CursorStyle,
"editor.cursorSurroundingLines": number,
"editor.find.showMatchesInScrollbar": boolean,
/**
 * 空文字は `tokens.css` のコード用フォントを表す。
 */
"editor.fontFamily": string,
"editor.fontLigatures": boolean,
"editor.fontSize": number,
"editor.guides.indentation": boolean,
"editor.insertSpaces": boolean,
"editor.letterSpacing": number,
/**
 * 倍率。Monaco は 0 より大きく 8 未満の値を倍率と解釈する。
 */
"editor.lineHeight": number,
"editor.lineNumbers": LineNumbers,
"editor.minimap.enabled": boolean,
"editor.padding.top": number,
"editor.pasteImage.directory": string,
"editor.renderControlCharacters": boolean,
"editor.renderLineHighlight": RenderLineHighlight,
"editor.renderWhitespace": RenderWhitespace,
"editor.rulers": Array<Ruler>,
"editor.scrollBeyondLastLine": boolean,
"editor.stickyScroll.enabled": boolean,
/**
 * 選択肢に `themes/` のファイルを含み、存在を判定できないため、文字列で持つ（ADR-0014）。
 */
"editor.theme": string,
"editor.tabSize": number,
"editor.wordSegmenterLocales": Array<string>,
"editor.wordSeparators": string,
"editor.wordWrap": WordWrap,
"editor.wordWrapColumn": number,
"editor.wordWrapIndicator": boolean,
"editor.wrappingIndent": WrappingIndent,
"explorer.exclude": Array<string>,
"explorer.temporaryTab": boolean,
"markdown.abbreviations": boolean,
"markdown.definitionLists": boolean,
"markdown.insertions": boolean,
"markdown.marks": boolean,
"markdown.multilineTables": boolean,
"markdown.subscript": boolean,
"markdown.superscript": boolean,
"marp.themes": Array<string>,
"outline.maxDepth": number,
/**
 * 空文字は `tokens.css` のコード用フォントを表す。
 */
"preview.codeFontFamily": string,
"preview.fontFamily": string,
"preview.fontSize": number,
"preview.frontMatter": FrontMatterStyle,
"preview.highlightChanges": boolean,
"preview.lineHeight": number,
/**
 * 単位は `ch`。
 */
"preview.maxWidth": number,
"preview.softBreak": boolean,
"preview.tableStyle": TableStyle,
"preview.theme": string,
"ui.language": UiLanguage,
"update.autoCheck": boolean,
"window.closeToTray": boolean,
"window.launchAtLogin": boolean, };

/**
 * NOTE: `broken` がある間は書き戻してはいけない。
 */
export type SettingsLoad = { values: Settings, broken: SettingsProblem | null, };

export type SettingsProblem = { path: string, message: string, };

export type TabArrival = { paths: Array<string>, transfer: number | null, };

export type TableStyle = "lines" | "grid" | "zebra";

export type Theme = "system" | "light" | "dark";

export type TraceConfig = { enabled: boolean,
/**
 * フロントが `performance.timeOrigin` を T0 起点に変換するための基準。
 */
t0EpochMs: number, };

export type TraceMark = { id: string, atMs: number, note?: string, };

export type TreeNode = { name: string, dir: boolean, children: Array<TreeNode>, };

export type UiLanguage = "auto" | "ja" | "en";

export type UpdateInfo = { version: string, notesUrl: string, };

export type UserTheme = { id: string, declarations: string, };

export type ViewMode = "preview" | "edit" | "split";

export type WindowRole = "main" | "satellite";

export type WordWrap = "off" | "on" | "wordWrapColumn" | "bounded";

export type WrappingIndent = "none" | "same" | "indent" | "deepIndent";

export type WriteRequest = { path: string, content: string, eol: Eol,
/**
 * 変わっていない行の改行を引き継ぐ元のファイル。無ければ全体を `eol` に揃える。
 */
eolSource: string | null, bom: boolean, encoding: Encoding,
/**
 * 新規ファイルには無い。
 */
expectedMtimeMs: number | null, };
