import { tick } from 'svelte';

import { openRightPane } from '@/features/panes';

let focusOutline: (() => void) | null = null;

export function registerOutlineFocus(focus: (() => void) | null): void {
  focusOutline = focus;
}

/** ペインを開いた直後はマウントされていないため、更新を 1 回待つ。 */
export async function showOutline(): Promise<void> {
  openRightPane();
  await tick();
  focusOutline?.();
}
