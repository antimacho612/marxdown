import { beforeEach, vi } from 'vitest';

import type { MarkdownParser } from '@/markdown/parser';
import type { ParseResult } from '@/markdown/protocol';

/** `vi.mock('@/markdown/parser', () => import('…/tests/parser'))` で本物と置き換えて使う。 */
export function createParser(): MarkdownParser {
  return { parse };
}

/** テストごとに、本文の文字数だけを描く動作へ戻る。 */
export const parse = vi.fn<MarkdownParser['parse']>();

beforeEach(() => {
  parse.mockReset().mockImplementation((text) => Promise.resolve(parsed(text)));
});

export function parsed(text: string, patch: Partial<ParseResult> = {}): ParseResult {
  return {
    blocks: [`<p>${text.length}</p>`],
    outline: [],
    frontMatter: null,
    frontMatterHtml: null,
    parseMs: 0.1,
    textStats: { chars: text.length, words: 1, readingMinutes: 1 },
    ...patch,
  };
}
