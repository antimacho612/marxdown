/** `src-tauri/src/settings/schema.rs` と 1 対 1 で対応する。 */

interface EnumEntry {
  kind: 'enum';
  values: readonly string[];
  default: string;
}

interface NumberEntry {
  kind: 'number';
  default: number;
  min: number;
  max: number;
}

interface BooleanEntry {
  kind: 'boolean';
  default: boolean;
}

interface StringEntry {
  kind: 'string';
  default: string;
}

export interface StyledRuler {
  column: number;
  color?: string;
}

export type Ruler = number | StyledRuler;

interface RulerListEntry {
  kind: 'ruler[]';
  default: readonly Ruler[];
  min: number;
  max: number;
  maxLength: number;
}

interface StringListEntry {
  kind: 'string[]';
  default: readonly string[];
  maxLength: number;
  maxItemLength: number;
}

export type SettingSchemaEntry =
  EnumEntry | NumberEntry | BooleanEntry | StringEntry | RulerListEntry | StringListEntry;

/** NOTE: `never` ではなく選択肢を返すと、型エラーが該当するキーの位置に出る。 */
type ValidateEntry<E> = E extends { kind: 'enum'; values: readonly string[]; default: infer D }
  ? D extends E['values'][number]
    ? E
    : { default: E['values'][number] }
  : E;

type ValidateSchema<T> = { [K in keyof T]: ValidateEntry<T[K]> };

function defineSettingsSchema<const T extends Record<string, SettingSchemaEntry>>(schema: T & ValidateSchema<T>): T {
  return schema;
}

export const SETTINGS_SCHEMA = defineSettingsSchema({
  theme: { kind: 'enum', values: ['system', 'light', 'dark'], default: 'system' },

  'editor.bracketPairColorization.enabled': { kind: 'boolean', default: false },
  'editor.cursorBlinking': {
    kind: 'enum',
    values: ['blink', 'smooth', 'phase', 'expand', 'solid'],
    default: 'blink',
  },
  'editor.cursorStyle': {
    kind: 'enum',
    values: ['line', 'block', 'underline', 'line-thin', 'block-outline', 'underline-thin'],
    default: 'line',
  },
  'editor.cursorSurroundingLines': { kind: 'number', default: 0, min: 0, max: 30 },
  'editor.find.showMatchesInScrollbar': { kind: 'boolean', default: true },
  /** 空文字は `tokens.css` のコード用フォントを表す。 */
  'editor.fontFamily': { kind: 'string', default: '' },
  'editor.fontLigatures': { kind: 'boolean', default: true },
  'editor.fontSize': { kind: 'number', default: 14, min: 8, max: 72 },
  'editor.guides.indentation': { kind: 'boolean', default: true },
  'editor.insertSpaces': { kind: 'boolean', default: true },
  'editor.letterSpacing': { kind: 'number', default: 0, min: -2, max: 10 },
  /**
   * 倍率。
   * Monaco は 0 より大きく 8 未満の値を倍率と解釈する。
   */
  'editor.lineHeight': { kind: 'number', default: 1.6, min: 1, max: 3 },
  'editor.lineNumbers': { kind: 'enum', values: ['off', 'on', 'relative', 'interval'], default: 'on' },
  'editor.minimap.enabled': { kind: 'boolean', default: false },
  'editor.padding.top': { kind: 'number', default: 12, min: 0, max: 100 },
  'editor.pasteImage.directory': { kind: 'string', default: '${documentFileName}.assets' },
  'editor.renderControlCharacters': { kind: 'boolean', default: true },
  'editor.renderLineHighlight': { kind: 'enum', values: ['none', 'gutter', 'line', 'all'], default: 'line' },
  'editor.renderWhitespace': {
    kind: 'enum',
    values: ['none', 'boundary', 'selection', 'trailing', 'all'],
    default: 'none',
  },
  'editor.rulers': { kind: 'ruler[]', default: [], min: 1, max: 500, maxLength: 8 },
  'editor.scrollBeyondLastLine': { kind: 'boolean', default: true },
  'editor.stickyScroll.enabled': { kind: 'boolean', default: true },
  /** NOTE: 選択肢を列挙すると、50 枚ぶんの名前がクリティカルパスに含まれる。 */
  'editor.theme': { kind: 'string', default: 'default' },
  'editor.tabSize': { kind: 'number', default: 2, min: 1, max: 8 },
  /** NOTE: 空では、日本語の文が句読点か空白まで 1 語として扱われる。 */
  'editor.wordSegmenterLocales': { kind: 'string[]', default: ['ja'], maxLength: 8, maxItemLength: 35 },
  'editor.wordSeparators': { kind: 'string', default: '`~!@#$%^&*()-=+[{]}\\|;:\'",.<>/?' },
  'editor.wordWrap': {
    kind: 'enum',
    values: ['off', 'on', 'wordWrapColumn', 'bounded'],
    default: 'on',
  },
  'editor.wordWrapColumn': { kind: 'number', default: 80, min: 20, max: 500 },
  'editor.wordWrapIndicator': { kind: 'boolean', default: false },
  'editor.wrappingIndent': { kind: 'enum', values: ['none', 'same', 'indent', 'deepIndent'], default: 'same' },

  'explorer.exclude': { kind: 'string[]', default: [], maxLength: 64, maxItemLength: 256 },
  'explorer.temporaryTab': { kind: 'boolean', default: true },

  'markdown.abbreviations': { kind: 'boolean', default: false },
  'markdown.definitionLists': { kind: 'boolean', default: false },
  'markdown.insertions': { kind: 'boolean', default: false },
  'markdown.marks': { kind: 'boolean', default: false },
  'markdown.multilineTables': { kind: 'boolean', default: false },
  'markdown.subscript': { kind: 'boolean', default: false },
  'markdown.superscript': { kind: 'boolean', default: false },
  'marp.themes': { kind: 'string[]', default: [], maxLength: 32, maxItemLength: 1024 },

  'outline.maxDepth': { kind: 'number', default: 6, min: 1, max: 6 },

  /** 空文字は `tokens.css` のコード用フォントを表す。 */
  'preview.codeFontFamily': { kind: 'string', default: '' },
  'preview.fontFamily': { kind: 'string', default: '' },
  'preview.fontSize': { kind: 'number', default: 16, min: 8, max: 72 },
  'preview.frontMatter': { kind: 'enum', values: ['table', 'code', 'hidden'], default: 'table' },
  'preview.lineHeight': { kind: 'number', default: 1.75, min: 1, max: 3 },
  /** 単位は `ch`。 */
  'preview.maxWidth': { kind: 'number', default: 72, min: 20, max: 200 },
  'preview.softBreak': { kind: 'boolean', default: false },
  'preview.tableStyle': { kind: 'enum', values: ['lines', 'grid', 'zebra'], default: 'lines' },
  'preview.theme': { kind: 'string', default: 'default' },

  'ui.language': { kind: 'enum', values: ['auto', 'ja', 'en'], default: 'auto' },

  'update.autoCheck': { kind: 'boolean', default: true },

  'window.closeToTray': { kind: 'boolean', default: true },

  'window.launchAtLogin': { kind: 'boolean', default: false },
});

type Schema = typeof SETTINGS_SCHEMA;

type ValueOf<E> = E extends { kind: 'enum'; values: readonly (infer V)[] }
  ? V
  : E extends { kind: 'number' }
    ? number
    : E extends { kind: 'boolean' }
      ? boolean
      : E extends { kind: 'string' }
        ? string
        : E extends { kind: 'ruler[]' }
          ? Ruler[]
          : E extends { kind: 'string[]' }
            ? string[]
            : never;

export type Settings = { -readonly [K in keyof Schema]: ValueOf<Schema[K]> };

export type SettingKey = keyof Settings;

export type SettingKind<K extends SettingKey> = Schema[K]['kind'];

/** `null` はキーの削除を表す。 */
export type SettingsPatch = { [K in SettingKey]?: Settings[K] | null };

export type NumericKey = { [K in keyof Schema]: Schema[K] extends { kind: 'number' } ? K : never }[keyof Schema];

export type EnumKey = { [K in keyof Schema]: Schema[K] extends { kind: 'enum' } ? K : never }[keyof Schema];

export type BooleanKey = { [K in keyof Schema]: Schema[K] extends { kind: 'boolean' } ? K : never }[keyof Schema];

export type Theme = Settings['theme'];
export type TableStyle = Settings['preview.tableStyle'];
export type FrontMatterStyle = Settings['preview.frontMatter'];
export type WordWrap = Settings['editor.wordWrap'];
export type LineNumbers = Settings['editor.lineNumbers'];
export type RenderWhitespace = Settings['editor.renderWhitespace'];
export type RenderLineHighlight = Settings['editor.renderLineHighlight'];
export type CursorStyle = Settings['editor.cursorStyle'];
export type CursorBlinking = Settings['editor.cursorBlinking'];

export const DEFAULT_SETTINGS: Settings = Object.fromEntries(
  Object.entries(SETTINGS_SCHEMA).map(([key, entry]) => [
    key,
    Array.isArray(entry.default) ? [...entry.default] : entry.default,
  ]),
) as Settings;

export function isNumericKey(key: SettingKey): key is NumericKey {
  return SETTINGS_SCHEMA[key].kind === 'number';
}

/** `NaN` と `Infinity` は既定値に戻す。 */
export function clampSetting(key: NumericKey, value: number): number {
  const { min, max } = SETTINGS_SCHEMA[key];
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS[key];
  return Math.min(max, Math.max(min, value));
}

export function settingChoices<K extends SettingKey>(key: K): readonly (Settings[K] & string)[] {
  const entry: SettingSchemaEntry = SETTINGS_SCHEMA[key];
  return (entry.kind === 'enum' ? entry.values : []) as readonly (Settings[K] & string)[];
}
