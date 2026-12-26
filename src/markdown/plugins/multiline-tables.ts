import type { MarkdownIt } from 'markdown-it';
import multimdTable from 'markdown-it-multimd-table';

/** NOTE: `multibody` が true だと、空行を挟んだ次の表が前の表の本文になる。 */
const OPTIONS = { multiline: true, rowspan: true, multibody: false, headerless: false };

/** NOTE: パッケージ同梱の型は `@types/markdown-it`（14）を参照しており、15 の `MarkdownIt` を渡せない。 */
type PluginMarkdownIt = Parameters<typeof multimdTable>[0];

/**
 * HACK: `markdown-it-multimd-table` 4.2.3 は、markdown-it 15 で削除された `md.utils.assign` を呼ぶ（upstream の issue #82）。
 * `md.utils` は全インスタンスで共有されるため、書き換えずに差し替えた `md` を渡す。
 */
export default function multilineTables(md: MarkdownIt): void {
  const compat = Object.create(md, { utils: { value: { ...md.utils, assign: Object.assign } } }) as PluginMarkdownIt;
  multimdTable(compat, OPTIONS);
}
