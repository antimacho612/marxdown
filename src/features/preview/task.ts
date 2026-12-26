/** 循環を避けるため、`links.ts` と同じく処理を注入で受け取る。 */

export interface TaskTargets {
  /** @param line 0 始まりの行番号。 */
  toggle: (line: number) => boolean | null;
}

let targets: TaskTargets | null = null;

export function installTaskHandler(container: HTMLElement, next: TaskTargets): () => void {
  targets = next;

  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const box = (event.target as Element | null)?.closest('.mx-task');
    if (box instanceof HTMLElement) toggle(box);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;

    const box = (event.target as Element | null)?.closest('.mx-task');
    if (!(box instanceof HTMLElement)) return;

    event.preventDefault();
    toggle(box);
  };

  container.addEventListener('click', onClick);
  container.addEventListener('keydown', onKeyDown);

  return () => {
    container.removeEventListener('click', onClick);
    container.removeEventListener('keydown', onKeyDown);
    targets = null;
  };
}

function toggle(box: HTMLElement): void {
  const item = box.closest('li[data-line]');
  const line = Number(item?.getAttribute('data-line'));
  if (!Number.isSafeInteger(line)) return;

  const checked = targets?.toggle(line);
  if (checked === null || checked === undefined) return;

  // NOTE: Preview だけを表示しているときは再描画されないため、ここで見た目を反映する。
  box.setAttribute('aria-checked', String(checked));
}
