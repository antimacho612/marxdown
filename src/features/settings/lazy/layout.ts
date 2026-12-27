import { tSettings } from '@/i18n/settings';
import type { SettingKey, SettingKind, Settings } from '@/platform';

type Labels<K extends SettingKey> = Readonly<Record<Settings[K] & string, string>>;

type WidgetFor<K extends SettingKey> =
  SettingKind<K> extends 'enum'
    ? { widget: 'radio' | 'select'; labels: Labels<K> }
    : SettingKind<K> extends 'number'
      ? { widget: 'number'; step: number }
      : SettingKind<K> extends 'boolean'
        ? { widget: 'toggle' }
        : SettingKind<K> extends 'string'
          ? { widget: 'text'; placeholder?: string } | { widget: 'theme' }
          : { widget: 'list'; placeholder: string };

type FieldOf<K extends SettingKey> = {
  kind: 'field';
  key: K;
  label: string;
  description?: string;
  visibleWhen?: (values: Settings) => boolean;
} & WidgetFor<K>;

export type FieldEntry = { [K in SettingKey]: FieldOf<K> }[SettingKey];

interface SectionEntry {
  kind: 'section';
  label: string;
}

interface SampleEntry {
  kind: 'sample';
  sample: 'content' | 'editor';
}

export type Entry = FieldEntry | SectionEntry | SampleEntry;

export interface Category {
  id: string;
  label: string;
  entries: readonly Entry[];
}

export type CategoryId = ReturnType<typeof buildLayout>[number]['id'];

function syntaxFields() {
  return (Object.keys(tSettings.markdown) as (keyof typeof tSettings.markdown)[]).map((name) => ({
    kind: 'field' as const,
    key: `markdown.${name}` as const,
    widget: 'toggle' as const,
    label: tSettings.markdown[name].label,
    description: tSettings.markdown[name].description,
  }));
}

function wraps(values: Settings): boolean {
  return values['editor.wordWrap'] !== 'off';
}

function wrapsByColumn(values: Settings): boolean {
  const wrap = values['editor.wordWrap'];
  return wrap === 'wordWrapColumn' || wrap === 'bounded';
}

/** NOTE: モジュールの評価時点では `tSettings` が空のため、定数にできない（ADR-0026）。 */
export function buildLayout() {
  return [
    {
      id: 'application',
      label: tSettings.categories.application,
      entries: [
        {
          kind: 'field',
          key: 'theme',
          widget: 'radio',
          label: tSettings.theme,
          description: tSettings.themeHint,
          labels: { system: tSettings.themeSystem, light: tSettings.themeLight, dark: tSettings.themeDark },
        },
        {
          kind: 'field',
          key: 'ui.language',
          widget: 'select',
          label: tSettings.language.label,
          description: tSettings.language.description,
          labels: tSettings.language.options,
        },
        {
          kind: 'field',
          key: 'window.closeToTray',
          widget: 'toggle',
          label: tSettings.window.closeToTray.label,
          description: tSettings.window.closeToTray.description,
        },
        {
          kind: 'field',
          key: 'window.launchAtLogin',
          widget: 'toggle',
          label: tSettings.window.launchAtLogin.label,
          description: tSettings.window.launchAtLogin.description,
        },
        {
          kind: 'field',
          key: 'update.autoCheck',
          widget: 'toggle',
          label: tSettings.update.autoCheck.label,
          description: tSettings.update.autoCheck.description,
        },
      ],
    },
    {
      id: 'preview',
      label: tSettings.categories.preview,
      entries: [
        {
          kind: 'field',
          key: 'preview.theme',
          widget: 'theme',
          label: tSettings.palette,
          description: tSettings.paletteHint,
        },
        {
          kind: 'field',
          key: 'preview.fontFamily',
          widget: 'text',
          label: tSettings.fontFamily,
          description: tSettings.fontFamilyHint,
          placeholder: tSettings.fontFamilyPlaceholder,
        },
        {
          kind: 'field',
          key: 'preview.codeFontFamily',
          widget: 'text',
          label: tSettings.codeFontFamily,
          description: tSettings.fontFamilyHint,
          placeholder: tSettings.fontFamilyPlaceholder,
        },
        {
          kind: 'field',
          key: 'preview.fontSize',
          widget: 'number',
          step: 1,
          label: tSettings.fontSize.label,
          description: tSettings.fontSize.description,
        },
        {
          kind: 'field',
          key: 'preview.lineHeight',
          widget: 'number',
          step: 0.05,
          label: tSettings.lineHeight.label,
          description: tSettings.lineHeight.description,
        },
        {
          kind: 'field',
          key: 'preview.maxWidth',
          widget: 'number',
          step: 1,
          label: tSettings.maxWidth.label,
          description: tSettings.maxWidth.description,
        },
        {
          kind: 'field',
          key: 'preview.softBreak',
          widget: 'toggle',
          label: tSettings.softBreak.label,
          description: tSettings.softBreak.description,
        },
        {
          kind: 'field',
          key: 'preview.frontMatter',
          widget: 'select',
          label: tSettings.frontMatter.label,
          description: tSettings.frontMatter.description,
          labels: tSettings.frontMatter.options,
        },
        {
          kind: 'field',
          key: 'preview.tableStyle',
          widget: 'select',
          label: tSettings.tableStyle.label,
          description: tSettings.tableStyle.description,
          labels: tSettings.tableStyle.options,
        },
        {
          kind: 'field',
          key: 'preview.highlightChanges',
          widget: 'toggle',
          label: tSettings.highlightChanges.label,
          description: tSettings.highlightChanges.description,
        },
        { kind: 'sample', sample: 'content' },
      ],
    },
    {
      id: 'editor',
      label: tSettings.categories.editor,
      entries: [
        {
          kind: 'field',
          key: 'editor.theme',
          widget: 'theme',
          label: tSettings.palette,
          description: tSettings.paletteHint,
        },
        { kind: 'sample', sample: 'editor' },

        { kind: 'section', label: tSettings.sections.font },
        {
          kind: 'field',
          key: 'editor.fontFamily',
          widget: 'text',
          label: tSettings.editor.fontFamily,
          description: tSettings.fontFamilyHint,
          placeholder: tSettings.fontFamilyPlaceholder,
        },
        {
          kind: 'field',
          key: 'editor.fontSize',
          widget: 'number',
          step: 1,
          label: tSettings.editor.fontSize.label,
          description: tSettings.editor.fontSize.description,
        },
        {
          kind: 'field',
          key: 'editor.lineHeight',
          widget: 'number',
          step: 0.05,
          label: tSettings.editor.lineHeight.label,
          description: tSettings.editor.lineHeight.description,
        },
        {
          kind: 'field',
          key: 'editor.letterSpacing',
          widget: 'number',
          step: 0.1,
          label: tSettings.editor.letterSpacing.label,
          description: tSettings.editor.letterSpacing.description,
        },
        {
          kind: 'field',
          key: 'editor.fontLigatures',
          widget: 'toggle',
          label: tSettings.editor.fontLigatures.label,
          description: tSettings.editor.fontLigatures.description,
        },

        { kind: 'section', label: tSettings.sections.display },
        {
          kind: 'field',
          key: 'editor.lineNumbers',
          widget: 'select',
          label: tSettings.editor.lineNumbers,
          labels: tSettings.editor.lineNumbersOptions,
        },
        {
          kind: 'field',
          key: 'editor.renderWhitespace',
          widget: 'select',
          label: tSettings.editor.renderWhitespace,
          labels: tSettings.editor.renderWhitespaceOptions,
        },
        {
          kind: 'field',
          key: 'editor.renderLineHighlight',
          widget: 'select',
          label: tSettings.editor.renderLineHighlight,
          labels: tSettings.editor.renderLineHighlightOptions,
        },
        {
          kind: 'field',
          key: 'editor.renderControlCharacters',
          widget: 'toggle',
          label: tSettings.editor.renderControlCharacters.label,
          description: tSettings.editor.renderControlCharacters.description,
        },
        {
          kind: 'field',
          key: 'editor.guides.indentation',
          widget: 'toggle',
          label: tSettings.editor.guidesIndentation.label,
          description: tSettings.editor.guidesIndentation.description,
        },
        {
          kind: 'field',
          key: 'editor.bracketPairColorization.enabled',
          widget: 'toggle',
          label: tSettings.editor.bracketPairColorization.label,
          description: tSettings.editor.bracketPairColorization.description,
        },
        {
          kind: 'field',
          key: 'editor.minimap.enabled',
          widget: 'toggle',
          label: tSettings.editor.minimap.label,
          description: tSettings.editor.minimap.description,
        },
        {
          kind: 'field',
          key: 'editor.stickyScroll.enabled',
          widget: 'toggle',
          label: tSettings.editor.stickyScroll.label,
          description: tSettings.editor.stickyScroll.description,
        },
        {
          kind: 'field',
          key: 'editor.find.showMatchesInScrollbar',
          widget: 'toggle',
          label: tSettings.editor.findMatchesInScrollbar,
        },
        {
          kind: 'field',
          key: 'editor.rulers',
          widget: 'list',
          placeholder: tSettings.editor.rulers.placeholder,
          label: tSettings.editor.rulers.label,
          description: tSettings.editor.rulers.description,
        },
        {
          kind: 'field',
          key: 'editor.padding.top',
          widget: 'number',
          step: 1,
          label: tSettings.editor.paddingTop.label,
          description: tSettings.editor.paddingTop.description,
        },

        { kind: 'section', label: tSettings.sections.input },
        {
          kind: 'field',
          key: 'editor.wordWrap',
          widget: 'select',
          label: tSettings.editor.wordWrap,
          labels: tSettings.editor.wordWrapOptions,
        },
        {
          kind: 'field',
          key: 'editor.wordWrapColumn',
          widget: 'number',
          step: 1,
          label: tSettings.editor.wordWrapColumn.label,
          description: tSettings.editor.wordWrapColumn.description,
          visibleWhen: wrapsByColumn,
        },
        {
          kind: 'field',
          key: 'editor.wordWrapIndicator',
          widget: 'toggle',
          label: tSettings.editor.wordWrapIndicator.label,
          description: tSettings.editor.wordWrapIndicator.description,
          visibleWhen: wraps,
        },
        {
          kind: 'field',
          key: 'editor.wrappingIndent',
          widget: 'select',
          label: tSettings.editor.wrappingIndent,
          labels: tSettings.editor.wrappingIndentOptions,
          visibleWhen: wraps,
        },
        {
          kind: 'field',
          key: 'editor.tabSize',
          widget: 'number',
          step: 1,
          label: tSettings.editor.tabSize.label,
          description: tSettings.editor.tabSize.description,
        },
        {
          kind: 'field',
          key: 'editor.insertSpaces',
          widget: 'toggle',
          label: tSettings.editor.insertSpaces.label,
          description: tSettings.editor.insertSpaces.description,
        },
        {
          kind: 'field',
          key: 'editor.wordSeparators',
          widget: 'text',
          label: tSettings.editor.wordSeparators.label,
          description: tSettings.editor.wordSeparators.description,
        },
        {
          kind: 'field',
          key: 'editor.wordSegmenterLocales',
          widget: 'list',
          placeholder: tSettings.editor.wordSegmenterLocales.placeholder,
          label: tSettings.editor.wordSegmenterLocales.label,
          description: tSettings.editor.wordSegmenterLocales.description,
        },
        {
          kind: 'field',
          key: 'editor.pasteImage.directory',
          widget: 'text',
          label: tSettings.editor.pasteImageDirectory.label,
          description: tSettings.editor.pasteImageDirectory.description,
        },
        {
          kind: 'field',
          key: 'editor.cursorStyle',
          widget: 'select',
          label: tSettings.editor.cursorStyle,
          labels: tSettings.editor.cursorStyleOptions,
        },
        {
          kind: 'field',
          key: 'editor.cursorBlinking',
          widget: 'select',
          label: tSettings.editor.cursorBlinking,
          labels: tSettings.editor.cursorBlinkingOptions,
        },
        {
          kind: 'field',
          key: 'editor.cursorSurroundingLines',
          widget: 'number',
          step: 1,
          label: tSettings.editor.cursorSurroundingLines.label,
          description: tSettings.editor.cursorSurroundingLines.description,
        },
        {
          kind: 'field',
          key: 'editor.scrollBeyondLastLine',
          widget: 'toggle',
          label: tSettings.editor.scrollBeyondLastLine.label,
          description: tSettings.editor.scrollBeyondLastLine.description,
        },
      ],
    },
    {
      id: 'markdown',
      label: tSettings.categories.markdown,
      entries: [
        ...syntaxFields(),
        {
          kind: 'field',
          key: 'marp.themes',
          widget: 'list',
          placeholder: tSettings.marp.themes.placeholder,
          label: tSettings.marp.themes.label,
          description: tSettings.marp.themes.description,
        },
      ],
    },
    {
      id: 'explorer',
      label: tSettings.categories.explorer,
      entries: [
        {
          kind: 'field',
          key: 'explorer.exclude',
          widget: 'list',
          placeholder: tSettings.explorer.exclude.placeholder,
          label: tSettings.explorer.exclude.label,
          description: tSettings.explorer.exclude.description,
        },
        {
          kind: 'field',
          key: 'explorer.temporaryTab',
          widget: 'toggle',
          label: tSettings.explorer.temporaryTab.label,
          description: tSettings.explorer.temporaryTab.description,
        },
      ],
    },
    {
      id: 'outline',
      label: tSettings.categories.outline,
      entries: [
        {
          kind: 'field',
          key: 'outline.maxDepth',
          widget: 'number',
          step: 1,
          label: tSettings.outline.maxDepth.label,
          description: tSettings.outline.maxDepth.description,
        },
      ],
    },
  ] as const satisfies readonly Category[];
}
