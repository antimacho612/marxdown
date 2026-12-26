import type { OutlineItem } from './plugins/line-map';
import type { TextStats } from './text-stats';

export interface ParseResult {
  id: number;
  chunks: string[];
  blocks: string[];
  outline: OutlineItem[];
  frontMatter: string | null;
  frontMatterHtml: string | null;
  parseMs: number;
  textStats: TextStats;
  marp?: MarpRender;
}

export interface MarpRender {
  slides: string[];
  css: string;
  outline: OutlineItem[];
  themeProblems?: MarpThemeProblem[];
}

export interface MarpThemeSet {
  themes: { path: string; css: string }[];
  problems: MarpThemeProblem[];
}

/** `no-theme-name` は、`@theme` の宣言が無く marp-core に拒否されたことを表す。 */
export interface MarpThemeProblem {
  path: string;
  kind: 'not-absolute' | 'missing' | 'not-css' | 'too-large' | 'too-many' | 'unreadable' | 'no-theme-name';
}

export type FrontMatterStyle = 'table' | 'code' | 'hidden';

export const DEFAULT_FIRST_CHUNK_BLOCKS = 40;
export const DEFAULT_CHUNK_BLOCKS = 200;

/** NOTE: `features/preview/paint.ts` と同じ判定でブロックの境界を求める。 */
export const LINE_HEAD = /^<[a-z][^\s/>]*\s[^>]*?\bdata-line[\s=/>]/i;
