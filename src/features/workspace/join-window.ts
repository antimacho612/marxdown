/** `lazy/handoff.ts` が `new-window.ts` を import するため、循環を避けて分ける。 */
import { once } from '@/lib/once';
import { MAIN_WINDOW, type TabArrival } from '@/platform';

import { workspace } from './workspace.svelte';

/**
 * NOTE: 同じ `Promise` を返すことで、呼んだ順に処理されることを保証する。
 * `TabStrip.svelte` がこの順序に依存する。
 */
export const loadHandoff = once(() => import('./lazy/handoff'));

export async function moveCurrentTabToMainLazily(): Promise<boolean> {
  const id = workspace.activeId;
  if (id === null) return false;
  const { moveTabToWindow } = await loadHandoff();
  return moveTabToWindow(id, MAIN_WINDOW);
}

export async function receiveTabLazily(arrival: TabArrival): Promise<boolean> {
  const { receiveTab } = await loadHandoff();
  return receiveTab(arrival);
}
