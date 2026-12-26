export interface SplitDocument {
  frontMatter: string | null;
  body: string;
  /** 本文が元の文書の何行目から始まるか（0 始まり）。 */
  bodyStartLine: number;
}

const FENCE = /^---[ \t]*$/;
const END_FENCE = /^(?:---|\.\.\.)[ \t]*$/;

export function splitFrontMatter(text: string): SplitDocument {
  // BOM は Rust 側で除去されるが、web プラットフォームの入力には残る。
  const source = text.startsWith('﻿') ? text.slice(1) : text;

  const lines = source.split('\n');
  if (lines.length < 2 || !FENCE.test(lines[0] ?? '')) {
    return { frontMatter: null, body: text, bodyStartLine: 0 };
  }

  for (let i = 1; i < lines.length; i++) {
    if (END_FENCE.test(lines[i] ?? '')) {
      const frontMatter = lines.slice(1, i).join('\n');
      const bodyStartLine = i + 1;
      return {
        frontMatter,
        body: lines.slice(bodyStartLine).join('\n'),
        bodyStartLine,
      };
    }
  }

  return { frontMatter: null, body: text, bodyStartLine: 0 };
}

export function frontMatterCodeHtml(source: string): string {
  return `<pre class="mx-front-matter"><code class="language-yaml">${escapeHtml(source)}</code></pre>`;
}

export function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"]/g, (char) => HTML_ESCAPES[char] ?? char);
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
