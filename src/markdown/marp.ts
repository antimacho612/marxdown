import { Marp } from '@marp-team/marp-core';
import type { MarkdownIt, StateCore, Token } from 'markdown-it';

import type { OutlineItem } from './plugins/line-map';
import type { MarpRender, MarpThemeProblem, MarpThemeSet } from './protocol';

/** NOTE: ここから静的に import すると、共有部分が別のチャンクになり critical path が増える。 */
export interface MarpHelpers {
  mathPlugin: (md: MarkdownIt) => void;
  extractOutline: (tokens: Token[]) => OutlineItem[];
}

let marp: Marp | null = null;
let registered: MarpThemeSet | null = null;

function createMarp({ mathPlugin, extractOutline }: MarpHelpers): Marp {
  const instance = new Marp({
    inlineSVG: true,
    // サニタイズで除去されるため、最初から出力させない。
    script: false,
    // 数式とハイライトは既存の遅延チャンクで描く（`vite.config.ts` の `marpStubs`）。
    math: false,
    // NOTE: twemoji は CDN から画像を読むため使わない（ADR-0023 §2.2）。
    emoji: { shortcode: true, unicode: false },
  });
  instance.highlighter = () => '';
  instance.use(mathPlugin);
  // NOTE: Marpit のコアルールがすべて済んだ後に置く。
  instance.markdown.core.ruler.push('mx_marp_lines', (state: StateCore) => {
    markSlides(state);
    (state.env as Partial<MarpEnv>).outline = extractOutline(state.tokens);
  });
  return instance;
}

const LINE_TOKENS = new Set([
  'marpit_slide_open',
  'heading_open',
  'paragraph_open',
  'blockquote_open',
  'bullet_list_open',
  'ordered_list_open',
  'list_item_open',
  'table_open',
]);

function markSlides(state: StateCore): void {
  for (const token of state.tokens) {
    if (LINE_TOKENS.has(token.type) && token.map) token.attrSet('data-line', String(token.map[0]));
  }
}

interface MarpEnv {
  htmlAsArray: true;
  outline?: MarpRender['outline'];
}

/** NOTE: 組み込みと同じ名前で上書きしたテーマを元に戻すため、テーマが変わるたびに作り直す。 */
export function renderMarp(text: string, helpers: MarpHelpers, themes: MarpThemeSet): MarpRender {
  let themeProblems: MarpThemeProblem[] | undefined;
  if (!marp || registered !== themes) {
    marp = createMarp(helpers);
    themeProblems = [...themes.problems, ...register(marp, themes)];
    registered = themes;
  }
  const env: MarpEnv = { htmlAsArray: true };
  const { html, css } = marp.render(text, env);
  return { slides: html, css, outline: env.outline ?? [], ...(themeProblems && { themeProblems }) };
}

function register(instance: Marp, themes: MarpThemeSet): MarpThemeProblem[] {
  const problems: MarpThemeProblem[] = [];
  for (const { path, css } of themes.themes) {
    try {
      instance.themeSet.add(css);
    } catch {
      problems.push({ path, kind: 'no-theme-name' });
    }
  }
  return problems;
}
