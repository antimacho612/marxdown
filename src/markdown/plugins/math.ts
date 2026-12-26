import type { MarkdownIt, StateBlock, StateInline, Token } from 'markdown-it';

const DOLLAR = 0x24;
const BACKSLASH = 0x5c;
const NEWLINE = 0x0a;
const ZERO = 0x30;
const NINE = 0x39;

function isSpace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === NEWLINE;
}

/** NOTE: 通貨の表記（`$5 と $10`）を数式にしないため、記号の内側の空白と、終了記号の直後の数字を認めない。 */
function mathInline(state: StateInline, silent: boolean): boolean {
  const start = state.pos;
  if (state.src.charCodeAt(start) !== DOLLAR) return false;

  const display = state.src.charCodeAt(start + 1) === DOLLAR;
  const markerLength = display ? 2 : 1;
  const contentStart = start + markerLength;
  if (contentStart >= state.posMax) return false;
  if (isSpace(state.src.charCodeAt(contentStart))) return false;

  let pos = contentStart;
  let end = -1;
  while (pos < state.posMax) {
    const code = state.src.charCodeAt(pos);
    if (code === BACKSLASH) {
      pos += 2;
      continue;
    }
    if (code === NEWLINE) return false;
    if (code === DOLLAR && (!display || state.src.charCodeAt(pos + 1) === DOLLAR)) {
      end = pos;
      break;
    }
    pos++;
  }
  if (end === -1 || end === contentStart) return false;
  if (isSpace(state.src.charCodeAt(end - 1))) return false;

  const after = state.src.charCodeAt(end + markerLength);
  if (after >= ZERO && after <= NINE) return false;

  if (!silent) {
    const token = state.push('math_inline', 'span', 0);
    token.markup = display ? '$$' : '$';
    token.content = state.src.slice(contentStart, end);
  }

  state.pos = end + markerLength;
  return true;
}

function lineStart(state: StateBlock, line: number): number {
  return (state.bMarks[line] ?? 0) + (state.tShift[line] ?? 0);
}

function mathBlock(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const start = lineStart(state, startLine);
  const max = state.eMarks[startLine] ?? 0;

  if ((state.sCount[startLine] ?? 0) - state.blkIndent >= 4) return false;
  if (start + 2 > max) return false;
  if (state.src.charCodeAt(start) !== DOLLAR || state.src.charCodeAt(start + 1) !== DOLLAR) return false;

  const firstLine = state.src.slice(start + 2, max).trimEnd();

  let content: string;
  let lastLine: number;

  if (firstLine.endsWith('$$')) {
    content = firstLine.slice(0, -2);
    lastLine = startLine;
  } else {
    const parts = [firstLine];
    let closed = false;
    lastLine = startLine;

    for (let line = startLine + 1; line < endLine; line++) {
      const text = state.src.slice(lineStart(state, line), state.eMarks[line] ?? 0).trimEnd();
      if (text.endsWith('$$')) {
        parts.push(text.slice(0, -2));
        lastLine = line;
        closed = true;
        break;
      }
      parts.push(text);
    }
    if (!closed) return false;
    content = parts.join('\n');
  }

  content = content.trim();
  if (content === '') return false;
  if (silent) return true;

  const token = state.push('math_block', 'div', 0);
  token.block = true;
  token.markup = '$$';
  token.content = content;
  token.map = [startLine, lastLine + 1];

  state.line = lastLine + 1;
  return true;
}

export function mathPlugin(md: MarkdownIt): void {
  md.inline.ruler.after('escape', 'math_inline', mathInline);
  md.block.ruler.before('fence', 'math_block', mathBlock, {
    alt: ['paragraph', 'reference', 'blockquote', 'list'],
  });

  const escape = md.utils.escapeHtml;

  md.renderer.rules['math_inline'] = (tokens: Token[], idx: number): string => {
    const token = tokens[idx];
    const mode = token?.markup === '$$' ? 'inline-display' : 'inline';
    return `<span class="mx-math" data-mx-math="${mode}">${escape(token?.content ?? '')}</span>`;
  };

  md.renderer.rules['math_block'] = (tokens: Token[], idx: number): string =>
    `<div class="mx-math" data-mx-math="block">${escape(tokens[idx]?.content ?? '')}</div>\n`;
}
