/** 循環を避けるため、`links.ts` と同じく処理を注入で受け取る。 */

export interface TaskTargets {
  /** @param line 0 始まりの行番号。 */
  toggle: (line: number) => boolean | null;
}

export function installTaskHandler(container: HTMLElement, targets: TaskTargets): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const box = (event.target as Element | null)?.closest('.mx-task');
    if (box instanceof HTMLElement) toggle(box, targets);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;

    const box = (event.target as Element | null)?.closest('.mx-task');
    if (!(box instanceof HTMLElement)) return;

    event.preventDefault();
    toggle(box, targets);
  };

  container.addEventListener('click', onClick);
  container.addEventListener('keydown', onKeyDown);

  return () => {
    container.removeEventListener('click', onClick);
    container.removeEventListener('keydown', onKeyDown);
  };
}

function toggle(box: HTMLElement, targets: TaskTargets): void {
  const item = box.closest('li[data-line]');
  const line = Number(item?.getAttribute('data-line'));
  if (!Number.isSafeInteger(line)) return;

  const checked = targets.toggle(line);
  if (checked === null) return;

  // NOTE: Preview だけを表示しているときは再描画されないため、ここで見た目を反映する。
  box.setAttribute('aria-checked', String(checked));
}
