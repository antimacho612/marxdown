/**
 * NOTE: Monaco のテーマは実際の色しか受け付けないため、CSS のトークンを読み出して反映する（ADR-0009）。
 * `data-theme` では `system` や配色による上書きを判別できないため、明暗は背景色の明度で判定する。
 */
import { monaco } from './monaco';

const THEME_NAME = 'marxdown';

/** 配色は面に適用されるため、`:root` からは読めない（ADR-0013）。 */
function tokenRoot(): HTMLElement {
  return document.querySelector<HTMLElement>('#mx-editor') ?? document.documentElement;
}

/** NOTE: カスタムプロパティは継承で解決されるため、トークンの起点の子要素に置く。 */
let probe: HTMLElement | null = null;

function probeElement(): HTMLElement {
  if (probe?.isConnected) return probe;

  const element = document.createElement('div');
  element.style.display = 'none';
  tokenRoot().append(element);
  probe = element;
  return element;
}

export function readValue(name: string): string {
  return getComputedStyle(tokenRoot()).getPropertyValue(name).trim();
}

export function readNumber(name: string, fallback: number): number {
  // eslint-disable-next-line unicorn/prefer-number-coercion -- 単位を除くために必要
  const value = Number.parseFloat(readValue(name));
  return Number.isFinite(value) ? value : fallback;
}

function readColor(name: string, fallback: string): string {
  const element = probeElement();
  element.style.color = '';
  element.style.color = `var(${name})`;

  const computed = getComputedStyle(element).color;
  const parts = /\(([^)]+)\)/u.exec(computed)?.[1];
  if (parts === undefined) return fallback;

  const numbers = parts
    .split(/[\s,/]+/u)
    // eslint-disable-next-line unicorn/prefer-number-coercion -- `32%` の `%` を除く
    .map((part) => Number.parseFloat(part))
    .filter((value) => Number.isFinite(value));

  const [red, green, blue, alpha] = numbers;
  if (red === undefined || green === undefined || blue === undefined) return fallback;

  const hex = [red, green, blue].map((value) => Math.round(value).toString(16).padStart(2, '0')).join('');
  if (alpha === undefined || alpha >= 1) return `#${hex}`;
  return `#${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

function isDark(background: string): boolean {
  const value = Number.parseInt(background.slice(1, 7), 16);
  const red = (value >> 16) & 0xff;
  const green = (value >> 8) & 0xff;
  const blue = value & 0xff;
  return (red * 299 + green * 587 + blue * 114) / 1000 < 128;
}

/** NOTE: Monarch は行頭の記法を 1 つのトークンにするため、記号と本文で色を分けられない。 */
function tokenRules(): monaco.editor.ITokenThemeRule[] {
  const structure = readColor('--mx-color-code-function', '#1d4ed8');
  const subtle = readColor('--mx-color-fg-subtle', '#8b8d98');

  return [
    { token: 'keyword.md', foreground: structure, fontStyle: 'bold' },
    { token: 'comment.md', foreground: readColor('--mx-color-fg-muted', '#60646c') },
    { token: 'strong.md', foreground: readColor('--mx-color-code-keyword', '#7c3aed'), fontStyle: 'bold' },
    { token: 'emphasis.md', foreground: readColor('--mx-color-code-number', '#b45309'), fontStyle: 'italic' },
    { token: 'variable.md', foreground: readColor('--mx-color-code-builtin', '#09728e') },
    // NOTE: 省略すると、Monaco の標準テーマの色が使われる。
    { token: 'variable.source.md', foreground: readColor('--mx-color-fg', '#1c2024') },
    { token: 'string.md', foreground: readColor('--mx-color-code-string', '#0f766e') },
    { token: 'string.link.md', foreground: readColor('--mx-color-accent', '#3b5bdb') },
    { token: 'string.target.md', foreground: readColor('--mx-color-code-variable', '#b91c1c') },
    { token: 'string.escape.md', foreground: subtle },
    { token: 'escape.md', foreground: subtle },
    { token: 'meta.separator.md', foreground: subtle },
    { token: 'tag.md', foreground: readColor('--mx-color-code-keyword', '#7c3aed') },
    { token: 'attribute.name.html.md', foreground: readColor('--mx-color-code-variable', '#b91c1c') },
    { token: 'string.html.md', foreground: readColor('--mx-color-code-string', '#0f766e') },
    { token: 'delimiter.html.md', foreground: subtle },
  ];
}

function buildTheme(): monaco.editor.IStandaloneThemeData {
  const background = readColor('--mx-color-bg', '#ffffff');
  const foreground = readColor('--mx-color-fg', '#1c2024');

  return {
    base: isDark(background) ? 'vs-dark' : 'vs',
    inherit: true,
    rules: tokenRules(),
    colors: {
      'editor.background': background,
      'editor.foreground': foreground,
      'editorCursor.foreground': foreground,
      'editorLineNumber.foreground': readColor('--mx-color-fg-subtle', '#8b8d98'),
      'editorLineNumber.activeForeground': readColor('--mx-color-fg-muted', '#60646c'),
      'editorWordWrapIndicator.foreground': readColor('--mx-color-fg-subtle', '#8b8d98'),
      'editor.lineHighlightBackground': readColor('--mx-color-bg-subtle', '#f6f7f9'),
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': readColor('--mx-color-selection', '#3b5bdb52'),
      'editor.selectionHighlightBackground': readColor('--mx-color-bg-hover', '#e3e6ea'),
      'editor.wordHighlightBackground': readColor('--mx-color-bg-hover', '#e3e6ea'),
      'editor.wordHighlightStrongBackground': readColor('--mx-color-bg-hover', '#e3e6ea'),
      'editor.findMatchBackground': readColor('--mx-color-search-current', '#3b5bdb'),
      'editor.findMatchHighlightBackground': readColor('--mx-color-search-match', '#ffc40073'),
      'editorOverviewRuler.findMatchForeground': readColor('--mx-color-search-current', '#3b5bdb'),
      // NOTE: スクロールバーには検索の一致だけを表示するため、同じ場所に描画される他の印は透明にする。
      'editorOverviewRuler.selectionHighlightForeground': '#00000000',
      'editorOverviewRuler.wordHighlightForeground': '#00000000',
      'editorOverviewRuler.wordHighlightStrongForeground': '#00000000',
      'editorOverviewRuler.wordHighlightTextForeground': '#00000000',
      'editorOverviewRuler.bracketMatchForeground': '#00000000',
      'scrollbarSlider.background': readColor('--mx-color-border', '#d9dbe0'),
      'scrollbarSlider.hoverBackground': readColor('--mx-color-border', '#d9dbe0'),
      'scrollbarSlider.activeBackground': readColor('--mx-color-border', '#d9dbe0'),
      'scrollbar.shadow': '#00000000',
      'editorStickyScroll.border': readColor('--mx-color-border', '#d9dbe0'),
      'editorStickyScrollHover.background': readColor('--mx-color-bg-hover', '#e3e6ea'),
      'editorBracketMatch.background': readColor('--mx-color-bg-hover', '#e3e6ea'),
      'editorBracketMatch.border': '#00000000',
      'editorIndentGuide.background1': readColor('--mx-color-border-subtle', '#e8eaee'),
      'editorIndentGuide.activeBackground1': readColor('--mx-color-border', '#d9dbe0'),
      'editorWidget.background': readColor('--mx-color-bg-subtle', '#f6f7f9'),
      'editorWidget.foreground': foreground,
      'editorWidget.border': readColor('--mx-color-border', '#d9dbe0'),
      'input.background': background,
      'input.foreground': foreground,
      'input.border': readColor('--mx-color-border', '#d9dbe0'),
      'inputOption.activeBorder': readColor('--mx-color-accent', '#3b5bdb'),
      focusBorder: readColor('--mx-color-accent', '#3b5bdb'),
      'menu.background': readColor('--mx-color-bg-subtle', '#f6f7f9'),
      'menu.foreground': foreground,
      'menu.border': readColor('--mx-color-border', '#d9dbe0'),
    },
  };
}

export function applyEditorTheme(): void {
  monaco.editor.defineTheme(THEME_NAME, buildTheme());
  monaco.editor.setTheme(THEME_NAME);
}

/**
 * CSS に現れる変化だけを検出する。
 * 折り返しやタブ幅は `watch-settings.svelte.ts` が扱う。
 */
export function watchEditorTokens(reapply: () => void): () => void {
  const observer = new MutationObserver(reapply);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] });

  // OS の明暗の切り替えは属性に現れないため、別に購読する。
  const media = globalThis.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', reapply);

  return () => {
    observer.disconnect();
    media.removeEventListener('change', reapply);
    probe?.remove();
    probe = null;
  };
}
