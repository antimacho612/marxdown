/**
 * NOTE: 再描画を避けるため、本文を描く前に同期的に適用する。
 * 既定値は書き込まず、`tokens.css` の値を使う。
 */
import { applyPreviewTheme } from '@/features/theme';
import { clampSetting, DEFAULT_SETTINGS, type NumericKey, type Settings } from '@/platform';

import { formatFontFamily } from './format';

export function applyAppearance(values: Settings): void {
  const root = document.documentElement;

  applyTheme(root, values.theme);
  applyPalette(document.querySelector(PREVIEW_ROOT), 'mxTheme', values['preview.theme']);
  applyPalette(document.querySelector(EDITOR_ROOT), 'mxEditorTheme', values['editor.theme']);

  applyPreviewTheme(values['preview.theme']);

  applyTableStyle(document.querySelector(PREVIEW_ROOT), values['preview.tableStyle']);

  const family = formatFontFamily(values['preview.fontFamily']);
  setVar(root, '--mx-font-content', family === null ? null : `${family}, var(--mx-font-content-stack)`);

  const codeFamily = formatFontFamily(values['preview.codeFontFamily']);
  setVar(root, '--mx-font-code', codeFamily === null ? null : `${codeFamily}, var(--mx-font-code-stack)`);

  setVar(root, '--mx-font-size-content', numeric(values, 'preview.fontSize', 'px'));
  setVar(root, '--mx-line-height', numeric(values, 'preview.lineHeight', ''));
  // px にすると、文字サイズを変えたときに 1 行あたりの文字数が変わる。
  setVar(root, '--mx-content-width', numeric(values, 'preview.maxWidth', 'ch'));
}

const PREVIEW_ROOT = '#mx-preview';
const EDITOR_ROOT = '#mx-editor';

/** NOTE: 同じ属性名にすると、エディター用の規則が `#mx-preview` にも一致する（ADR-0014 §3.3）。 */
function applyPalette(element: HTMLElement | null, attribute: 'mxTheme' | 'mxEditorTheme', palette: string): void {
  if (!element) return;
  if (palette === 'default') delete element.dataset[attribute];
  else element.dataset[attribute] = palette;
}

function applyTableStyle(element: HTMLElement | null, style: Settings['preview.tableStyle']): void {
  if (!element) return;
  if (style === 'lines') delete element.dataset['mxTableStyle'];
  else element.dataset['mxTableStyle'] = style;
}

function applyTheme(root: HTMLElement, theme: Settings['theme']): void {
  if (theme === 'system') delete root.dataset['theme'];
  else root.dataset['theme'] = theme;
}

function numeric(values: Settings, key: NumericKey, unit: string): string | null {
  const value = clampSetting(key, values[key]);
  if (value === DEFAULT_SETTINGS[key]) return null;
  return `${String(value)}${unit}`;
}

function setVar(root: HTMLElement, name: string, value: string | null): void {
  if (value === null) root.style.removeProperty(name);
  else root.style.setProperty(name, value);
}
