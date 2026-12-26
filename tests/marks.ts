/** NOTE: `src/features/editor/` に置くと、`vite.config.ts` の `chunkFileNames` が `editor` チャンクの一部として扱う。 */

export interface MarkedRange {
  from: number;
  to: number;
}

/** カーソルや選択範囲は `|` で書く（`'- a|'` / `'|word|'`）。 */
export function parseMarks(source: string): { doc: string; ranges: MarkedRange[] } {
  const positions: number[] = [];
  let doc = '';

  for (const char of source) {
    if (char === '|') positions.push(doc.length);
    else doc += char;
  }

  if (positions.length === 0) return { doc, ranges: [{ from: 0, to: 0 }] };

  const ranges: MarkedRange[] = [];
  for (let i = 0; i < positions.length; i += 2) {
    const from = positions[i] ?? 0;
    ranges.push({ from, to: positions[i + 1] ?? from });
  }

  return { doc, ranges };
}

export function printMarks(doc: string, ranges: readonly MarkedRange[]): string {
  const marks = ranges
    .flatMap((range) => (range.from === range.to ? [range.from] : [range.from, range.to]))
    .toSorted((a, b) => b - a);

  let out = doc;
  for (const at of marks) out = `${out.slice(0, at)}|${out.slice(at)}`;
  return out;
}
