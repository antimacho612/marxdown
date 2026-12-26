/** NOTE: 本文に `<input>` を入れないため、`markdown-it-task-lists` は使わない（ADR-0006）。 */
import type { MarkdownIt, StateCore, Token } from 'markdown-it';

const MARKER = /^\[([\sxX])\] /;

const MARKER_LENGTH = 3;

function checkbox(checked: boolean): string {
  return `<span class="mx-task" role="checkbox" tabindex="0" aria-checked="${String(checked)}"></span>`;
}

function isTaskItem(tokens: Token[], index: number): boolean {
  return (
    tokens[index]?.type === 'inline' &&
    tokens[index - 1]?.type === 'paragraph_open' &&
    tokens[index - 2]?.type === 'list_item_open' &&
    MARKER.test(tokens[index]?.content ?? '')
  );
}

function todoify(token: Token, TokenConstructor: typeof Token): void {
  const checked = /^\[[xX]\]/.test(token.content);

  const box = new TokenConstructor('html_inline', '', 0);
  box.content = checkbox(checked);
  token.children?.unshift(box);

  // `children[0]` は、いま入れたチェックボックスである。
  const text = token.children?.[1];
  if (text) text.content = text.content.slice(MARKER_LENGTH);
  token.content = token.content.slice(MARKER_LENGTH);
}

function parentIndex(tokens: Token[], index: number): number {
  const level = (tokens[index]?.level ?? 0) - 1;
  for (let i = index - 1; i >= 0; i--) {
    if (tokens[i]?.level === level) return i;
  }
  return -1;
}

export function taskListPlugin(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'mx_task_list', (state: StateCore) => {
    const tokens = state.tokens;
    for (let i = 2; i < tokens.length; i++) {
      if (!isTaskItem(tokens, i)) continue;

      const inline = tokens[i];
      if (!inline) continue;
      todoify(inline, state.Token);

      tokens[i - 2]?.attrJoin('class', 'task-list-item');
      const parent = parentIndex(tokens, i - 2);
      if (parent >= 0) tokens[parent]?.attrJoin('class', 'contains-task-list');
    }
    return true;
  });
}
