import type { MarkdownIt, RendererRule, Token } from 'markdown-it';

const BLOCK_OPEN_RULES = [
  'paragraph_open',
  'heading_open',
  'blockquote_open',
  'bullet_list_open',
  'ordered_list_open',
  'list_item_open',
  'dl_open',
  'hr',
  'html_block',
] as const;

/**
 * トークンの属性を出力しないレンダラを持つ規則。
 * 出力した HTML の先頭のタグに属性を差し込む。
 */
const RAW_OPEN_RULES = [
  ['fence', '<pre'],
  ['code_block', '<pre'],
  ['alert_open', '<div'],
  ['math_block', '<div'],
  ['mermaid_block', '<div'],
  // `table.ts` が包む `<div>` に付け、表を 1 つのブロックとして扱えるようにする。
  ['table_open', '<div'],
] as const;

export function lineMapPlugin(md: MarkdownIt): void {
  for (const rule of BLOCK_OPEN_RULES) {
    const original = md.renderer.rules[rule];

    const patched: RendererRule = (tokens, idx, options, env, self) => {
      const token = tokens[idx];
      if (token?.map) {
        // `token.map` は 0 始まりの [開始行, 終了行) である。
        token.attrSet('data-line', String(token.map[0]));
      }
      return original ? original(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
    };
    md.renderer.rules[rule] = patched;
  }

  for (const [rule, tag] of RAW_OPEN_RULES) {
    const original = md.renderer.rules[rule];

    const patched: RendererRule = (tokens, idx, options, env, self) => {
      const html = original ? original(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
      const line = tokens[idx]?.map?.[0];
      if (line === undefined) return html;
      return html.replace(tag, `${tag} data-line="${line}"`);
    };
    md.renderer.rules[rule] = patched;
  }
}

/** 行番号は 0 始まりである。 */
export interface OutlineItem {
  level: number;
  text: string;
  line: number;
  slug: string;
}

export function extractOutline(tokens: Token[]): OutlineItem[] {
  const out: OutlineItem[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const open = tokens[i];
    if (open?.type !== 'heading_open') continue;
    const inline = tokens[i + 1];
    out.push({
      level: Number(open.tag.slice(1)),
      text: inline?.content ?? '',
      line: open.map?.[0] ?? 0,
      slug: String(open.attrGet('id') ?? ''),
    });
  }
  return out;
}
