import type { monaco } from '@/features/editor/lazy/monaco';
import type { RenderedBlock } from '@/features/preview';
import { splitFrontMatter } from '@/markdown/plugins/front-matter';

/** 1 度に編集する行の範囲。1 始まりで、`end` の行を含む。 */
export interface Region {
  start: number;
  end: number;
  /** 描画したブロックの先頭のノード。Front Matter と空の文書では `null`。 */
  head: ChildNode | null;
}

/**
 * 文書を、描画したブロックごとの範囲に分ける。
 * リンクの定義のように描画されない行は、前のブロックに含める。前に無ければ最初のブロックに含める。
 */
export function regionsOf(model: monaco.editor.ITextModel, blocks: readonly RenderedBlock[]): Region[] {
  const last = model.getLineCount();
  const frontMatterEnd = model.getLineContent(1).startsWith('---')
    ? splitFrontMatter(model.getValue()).bodyStartLine
    : 0;
  const regions: Region[] = frontMatterEnd > 0 ? [{ start: 1, end: frontMatterEnd, head: null }] : [];
  if (frontMatterEnd >= last) return regions;

  let bodyStart = frontMatterEnd + 1;
  while (bodyStart < last && isBlank(model, bodyStart)) bodyStart++;

  const heads: (ChildNode | null)[] = blocks.length === 0 ? [null] : blocks.map(({ head }) => head);
  const starts = heads.map((_, index) => (index === 0 ? bodyStart : Math.min(last, (blocks[index]?.line ?? 0) + 1)));
  for (const [index, head] of heads.entries()) {
    const start = starts[index] ?? last;
    let end = Math.max(start, (starts[index + 1] ?? last + 1) - 1);
    while (end > start && isBlank(model, end)) end--;
    regions.push({ start, end, head });
  }
  return regions;
}

export function regionAtLine(regions: readonly Region[], line: number): Region | undefined {
  return regions.findLast(({ start }) => start <= line) ?? regions[0];
}

/** `node` を描画したブロックの範囲を返す。 */
export function regionOfNode(regions: readonly Region[], node: Node): Region | undefined {
  return regions.findLast(
    ({ head }) =>
      head !== null &&
      (head.contains(node) || (head.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0),
  );
}

function isBlank(model: monaco.editor.ITextModel, line: number): boolean {
  return model.getLineFirstNonWhitespaceColumn(line) === 0;
}
