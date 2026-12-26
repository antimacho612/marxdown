/** サニタイズはここでは行わない（ADR-0006）。 */
import MarkdownItCallable, { type MarkdownIt, type Token } from 'markdown-it';
import anchor from 'markdown-it-anchor';
import footnote from 'markdown-it-footnote';
import githubAlerts from 'markdown-it-github-alerts';

import { splitFrontMatter } from './plugins/front-matter';
import { extractOutline, lineMapPlugin, type OutlineItem } from './plugins/line-map';
import { linkTitlePlugin } from './plugins/link-title';
import { mathPlugin } from './plugins/math';
import { mermaidPlugin } from './plugins/mermaid';
import { useSyntax } from './plugins/syntax';
import { tablePlugin } from './plugins/table';
import { taskListPlugin } from './plugins/task-list';
import { LINE_HEAD } from './protocol';

export { frontMatterCodeHtml } from './plugins/front-matter';
export { loadSyntax, SYNTAX_NAMES, type SyntaxName } from './plugins/syntax';
export { extractOutline } from './plugins/line-map';
export { mathPlugin } from './plugins/math';

export interface RenderResult {
  html: string;
  outline: OutlineItem[];
  frontMatter: string | null;
  blockCount: number;
}

export interface RenderConfig {
  breaks?: boolean;
  syntax?: readonly string[];
}

let cached: MarkdownIt | null = null;
let cachedKey: string | null = null;

function configKey(config: RenderConfig): string {
  return `${String(config.breaks ?? false)}|${(config.syntax ?? []).toSorted().join(',')}`;
}

export function createMarkdownIt(config: RenderConfig = {}): MarkdownIt {
  const md = new MarkdownItCallable({
    // NOTE: 出力は必ず DOMPurify に通す（ADR-0006）。
    html: true,
    linkify: true,
    breaks: config.breaks ?? false,
    typographer: false,
  });

  md.use(anchor, { slugify: slugifyHeading });

  md.use(githubAlerts);

  md.use(footnote);

  md.use(taskListPlugin);

  // NOTE: 記号だけを見つけ、数式の解釈は遅延チャンクの KaTeX で行う。
  md.use(mathPlugin);

  md.use(mermaidPlugin);

  md.use(tablePlugin);

  md.use(linkTitlePlugin);

  // NOTE: 追加記法が標準の記法の解釈を変えないよう、後に置く。
  useSyntax(md, config.syntax ?? []);

  // NOTE: `md.renderer.rules` をその時点の内容ごと包むため、必ず最後に登録する。
  md.use(lineMapPlugin);

  return md;
}

export function getMarkdownIt(config: RenderConfig = {}): MarkdownIt {
  const key = configKey(config);
  if (cached === null || cachedKey !== key) {
    cached = createMarkdownIt(config);
    cachedKey = key;
  }
  return cached;
}

/** NOTE: 追加記法の読み込みが済むと、設定が同じでも結果が変わる。 */
export function resetMarkdownIt(): void {
  cached = null;
  cachedKey = null;
}

export function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\s　]+/g, '-')
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, '');
}

export function render(text: string, config: RenderConfig = {}): RenderResult {
  const md = getMarkdownIt(config);
  const { frontMatter, body, bodyStartLine } = splitFrontMatter(text);

  const env: Record<string, unknown> = {};
  const tokens = md.parse(body, env);

  if (bodyStartLine > 0) shiftTokenLines(tokens, bodyStartLine);

  const html = md.renderer.render(tokens, md.options, env);

  return {
    html,
    outline: extractOutline(tokens),
    frontMatter,
    blockCount: tokens.filter((t: Token) => t.level === 0 && t.nesting >= 0).length,
  };
}

function shiftTokenLines(tokens: Token[], offset: number): void {
  for (const token of tokens) {
    if (token.map) token.map = [token.map[0] + offset, token.map[1] + offset];
    if (token.children) shiftTokenLines(token.children, offset);
  }
}

export function renderChunks(
  text: string,
  firstChunkBlocks: number,
  chunkBlocks: number,
  config: RenderConfig = {},
): {
  chunks: string[];
  blocks: string[];
  outline: OutlineItem[];
  frontMatter: string | null;
} {
  const md = getMarkdownIt(config);
  const { frontMatter, body, bodyStartLine } = splitFrontMatter(text);

  const env: Record<string, unknown> = {};
  const tokens = md.parse(body, env);
  if (bodyStartLine > 0) shiftTokenLines(tokens, bodyStartLine);

  const chunks: string[] = [];
  const blocks: string[] = [];
  let pending: string[] = [];
  let start = 0;
  let count = 0;
  let limit = firstChunkBlocks;

  const pushBlock = (end: number): void => {
    const html = md.renderer.render(tokens.slice(start, end), md.options, env);
    start = end;
    pending.push(html);
    const last = blocks.length - 1;
    if (last >= 0 && !LINE_HEAD.test(html)) blocks[last] += html;
    else blocks.push(html);
  };

  // NOTE: `footnote_anchor` は `<li>` の内側でも level 0 / nesting 0 になり、下の判定ではブロックの終端と区別できない。
  const footnoteBlock = tokens.findIndex((t) => t.type === 'footnote_block_open');
  const cutEnd = footnoteBlock === -1 ? tokens.length : footnoteBlock;

  for (let i = 0; i < cutEnd; i++) {
    const token = tokens[i];
    if (!token) continue;
    if (token.level === 0 && token.nesting <= 0) {
      pushBlock(i + 1);
      count++;
      if (count >= limit) {
        chunks.push(pending.join(''));
        pending = [];
        count = 0;
        limit = chunkBlocks;
      }
    }
  }

  if (start < tokens.length) pushBlock(tokens.length);
  if (pending.length > 0) chunks.push(pending.join(''));

  return { chunks, blocks, outline: extractOutline(tokens), frontMatter };
}

export function marpFrontMatter(text: string): string | null {
  if (!/^\u{FEFF}?---/u.test(text)) return null;
  const { frontMatter } = splitFrontMatter(text);
  return frontMatter !== null && /^marp[ \t]*:[ \t]*true[ \t]*(?:#.*)?$/m.test(frontMatter) ? frontMatter : null;
}
