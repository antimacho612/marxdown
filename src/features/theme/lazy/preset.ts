/** 範囲は ADR-0013 §3.3 による。 */
export type TokenKey =
  | 'bg'
  | 'bgSubtle'
  | 'bgInset'
  | 'bgHover'
  | 'fg'
  | 'fgMuted'
  | 'fgSubtle'
  | 'border'
  | 'borderSubtle'
  | 'accent'
  | 'comment'
  | 'keyword'
  | 'string'
  | 'number'
  | 'function'
  | 'variable'
  | 'builtin';

const TOKENS: Record<TokenKey, string> = {
  bg: '--mx-color-bg',
  bgSubtle: '--mx-color-bg-subtle',
  bgInset: '--mx-color-bg-inset',
  bgHover: '--mx-color-bg-hover',
  fg: '--mx-color-fg',
  fgMuted: '--mx-color-fg-muted',
  fgSubtle: '--mx-color-fg-subtle',
  border: '--mx-color-border',
  borderSubtle: '--mx-color-border-subtle',
  accent: '--mx-color-accent',
  comment: '--mx-color-code-comment',
  keyword: '--mx-color-code-keyword',
  string: '--mx-color-code-string',
  number: '--mx-color-code-number',
  function: '--mx-color-code-function',
  variable: '--mx-color-code-variable',
  builtin: '--mx-color-code-builtin',
};

export interface PairPreset {
  label: string;
  scheme?: undefined;
  /**
   * 出典。
   * 本家に無い組み合わせを含む場合はその旨も書く。
   */
  origin: string;
  colors: Record<TokenKey, readonly [light: string, dark: string]>;
}

export interface PinnedPreset {
  label: string;
  scheme: 'light' | 'dark';
  origin: string;
  colors: Record<TokenKey, string>;
}

export type Preset = PairPreset | PinnedPreset;

export interface ThemeSummary {
  id: string;
  label: string;
  scheme?: 'light' | 'dark';
  user: boolean;
}

export function declarations(preset: Preset): string {
  const lines: string[] = [];
  if (preset.scheme !== undefined) lines.push(`color-scheme:${preset.scheme};`);

  for (const [key, name] of Object.entries(TOKENS)) {
    const value = preset.colors[key as TokenKey];
    lines.push(`${name}:${typeof value === 'string' ? value : `light-dark(${value[0]},${value[1]})`};`);
  }

  lines.push(`--mx-color-selection:color-mix(in srgb,var(--mx-color-accent) 32%,transparent);`);
  return lines.join('');
}
