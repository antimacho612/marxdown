import { shown } from './shown.svelte';
import { getDocumentText, replaceDocumentLine } from './text';

const TASK_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\][ \t])/;

/** @param line 0 始まりの行番号（`data-line` の値）。 */
export function toggleTaskAtLine(line: number): boolean | null {
  const lines = getDocumentText().split('\n');
  const target = lines[line];
  if (target === undefined) return null;

  const matched = TASK_LINE.exec(target);
  if (!matched) return null;

  const checked = matched[2] !== ' ';
  const replaced = `${matched[1] ?? ''}${checked ? ' ' : 'x'}${matched[3] ?? ''}${target.slice(matched[0].length)}`;

  if (!replaceDocumentLine(line, replaced)) return null;

  shown.session.textDirty = true;
  return !checked;
}
