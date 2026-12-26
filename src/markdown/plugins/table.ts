/** NOTE: `style` は `markdown/sanitize.ts` で除去されるため、揃えの指定を `data-mx-align` へ移す。 */
import type { MarkdownIt, StateCore, Token } from 'markdown-it';

const ALIGNS = ['left', 'center', 'right'] as const;

type Align = (typeof ALIGNS)[number];

const NUMERIC = /^[+-]?\d+(?:\.\d+)?$/;

const NEUTRAL = new Set(['', '-', '--', '–', '—', 'ー', '/', 'n/a', 'na', '?', '不明', 'なし']);

function normalizeNumber(text: string): string {
  return text
    .replaceAll(/[\s,，]/gu, '')
    .replace(/^[¥$€£￥]/u, '')
    .replace(/[%％]$/u, '');
}

function isNumeric(text: string): boolean {
  return NUMERIC.test(normalizeNumber(text));
}

function alignOf(token: Token): Align | null {
  const style = token.attrGet('style');
  if (style === null) return null;
  return ALIGNS.find((align) => String(style).includes(`text-align:${align}`)) ?? null;
}

interface Cell {
  token: Token;
  text: string;
}

interface Table {
  head: Cell[];
  body: Cell[][];
}

function collect(tokens: Token[], start: number): { table: Table; end: number } {
  const head: Cell[] = [];
  const body: Cell[][] = [];

  let inBody = false;
  let row: Cell[] | null = null;
  let i = start + 1;

  for (; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    if (token.type === 'table_close') break;

    switch (token.type) {
      case 'tbody_open': {
        inBody = true;
        break;
      }
      case 'tr_open': {
        row = [];
        break;
      }
      case 'tr_close': {
        if (inBody && row) body.push(row);
        row = null;
        break;
      }
      case 'th_open':
      case 'td_open': {
        const text = tokens[i + 1]?.type === 'inline' ? (tokens[i + 1]?.content.trim() ?? '') : '';
        const cell = { token, text };
        if (inBody) row?.push(cell);
        else head.push(cell);
        break;
      }
      default: {
        break;
      }
    }
  }

  return { table: { head, body }, end: i };
}

function isNumericColumn(table: Table, column: number): boolean {
  let numbers = 0;

  for (const row of table.body) {
    const text = row[column]?.text;
    if (text === undefined) continue;
    if (NEUTRAL.has(text.toLowerCase())) continue;
    if (!isNumeric(text)) return false;
    numbers++;
  }

  return numbers > 0;
}

function applyAlign(cell: Cell, align: Align): void {
  cell.token.attrSet('data-mx-align', align);
}

function applyColumns(table: Table): void {
  for (const [column, header] of table.head.entries()) {
    const explicit = alignOf(header.token);
    const cells = [header, ...table.body.map((row) => row[column]).filter((cell) => cell !== undefined)];

    if (explicit !== null) {
      for (const cell of cells) applyAlign(cell, explicit);
      continue;
    }

    if (!isNumericColumn(table, column)) continue;

    for (const cell of cells) {
      applyAlign(cell, 'right');
      cell.token.attrSet('data-mx-num', '');
    }
  }
}

function dropStyle(tokens: Token[], start: number, end: number): void {
  for (let i = start; i <= end; i++) {
    const token = tokens[i];
    if (token && (token.type === 'th_open' || token.type === 'td_open')) {
      const index = token.attrIndex('style');
      if (index >= 0) token.attrs?.splice(index, 1);
    }
  }
}

export function tablePlugin(md: MarkdownIt): void {
  md.core.ruler.push('mx_table', (state: StateCore) => {
    const tokens = state.tokens;

    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i]?.type !== 'table_open') continue;

      const { table, end } = collect(tokens, i);
      applyColumns(table);
      dropStyle(tokens, i, end);

      i = end;
    }

    return true;
  });

  const openRule = md.renderer.rules['table_open'];
  md.renderer.rules['table_open'] = (tokens, idx, options, env, self) => {
    const rendered = openRule ? openRule(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
    return `<div class="mx-table">${rendered}`;
  };

  const closeRule = md.renderer.rules['table_close'];
  md.renderer.rules['table_close'] = (tokens, idx, options, env, self) => {
    const rendered = closeRule ? closeRule(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
    return `${rendered}</div>\n`;
  };
}
