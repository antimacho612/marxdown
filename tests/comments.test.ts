import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const SOURCES = globSync(
  [
    '{src,site,tests,e2e,bench,scripts,.storybook}/**/*.{ts,mjs,svelte,css}',
    'src-tauri/{src,tests}/**/*.rs',
    '*.config.{js,ts}',
  ],
  { cwd: ROOT, exclude: (path) => /node_modules|dist|storybook-static/.test(path) },
).map((path) => path.replaceAll('\\', '/'));

const MAX_LINES = 5;

const FORBIDDEN: ReadonlyArray<readonly [name: string, pattern: RegExp]> = [
  ['罫線や区切り線', /[=─━*~#-]{4,}/],
  ['見出し', /^#{1,6} /m],
  ['太字', /\*\*[^*\s][^*]*\*\*/],
  ['非公開の設計ドキュメントのパス', /\b(?:docs|design|architecture|conventions|adr)\/[\w./-]+\.md\b/i],
];

const MARKER = /^(?:\/\/[!/]?|\/\*\*?)/;
const SVELTE_MARKER = /^(?:\/\/[!/]?|\{?\/\*\*?|<!--)/;

interface Comment {
  line: number;
  text: string;
  length: number;
}

function commentsOf(path: string, source: string): Comment[] {
  const found: Comment[] = [];
  let open: { start: number; end: string; lines: string[] } | null = null;

  const close = (): void => {
    if (open) found.push({ line: open.start, text: open.lines.join('\n'), length: open.lines.length });
    open = null;
  };

  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (open?.end === '') {
      if (line.startsWith('//')) {
        open.lines.push(line.replace(/^\/\/[!/]? ?/, ''));
        continue;
      }
      close();
    }
    if (open) {
      open.lines.push(line.replace(/^\*(?!\/) ?/, ''));
      if (line.includes(open.end)) close();
      continue;
    }

    const marker = (path.endsWith('.svelte') ? SVELTE_MARKER : MARKER).exec(line)?.[0];
    if (marker === undefined) continue;
    const end = marker.startsWith('//') ? '' : marker === '<!--' ? '-->' : '*/';
    open = { start: index + 1, end, lines: [line.slice(marker.length).trim()] };
    if (end !== '' && line.includes(end)) close();
  }
  close();
  return found;
}

const COMMENTS = SOURCES.flatMap((path) =>
  commentsOf(path, readFileSync(`${ROOT}/${path}`, 'utf8')).map((comment) => ({
    ...comment,
    at: `${path}:${comment.line}`,
  })),
);

describe('コメントの規約', () => {
  it('対象のファイルとコメントを読めている', () => {
    expect(SOURCES.length).toBeGreaterThan(300);
    expect(COMMENTS.length).toBeGreaterThan(100);
  });

  it(`1 つのコメントは ${MAX_LINES} 行までにする`, () => {
    expect(COMMENTS.filter(({ length }) => length > MAX_LINES).map(({ at, length }) => `${at} (${length} 行)`)).toEqual(
      [],
    );
  });

  it.each(FORBIDDEN)('%sを書かない', (_name, pattern) => {
    expect(COMMENTS.filter(({ text }) => pattern.test(text.replaceAll(/`[^`]*`/g, ''))).map(({ at }) => at)).toEqual(
      [],
    );
  });
});
