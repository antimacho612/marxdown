/** 本文は記録しない（N-CMP-03）。 */
import { isSatellite } from '@/features/view';
import { getPlatform } from '@/platform';

import { activateTab, openPathInNewTab, tabMeta, tabsStore } from './tabs.svelte';

let written = '';

export async function restoreSession(paths: readonly string[], active: number): Promise<void> {
  const shownId = tabsStore.activeId;
  let missing = 0;
  for (const [index, path] of paths.entries()) {
    if (index === active) continue;
    // eslint-disable-next-line no-await-in-loop -- 添字の挿入が前の 1 枚の完了に依存する（並行にすると並びが崩れる）
    const opened = await openPathInNewTab(path, { index: index - missing, remember: false });
    if (!opened) missing += 1;
  }
  // NOTE: 開けないファイルがあると位置がずれるため、ID で戻す。
  if (shownId !== null) await activateTab(shownId);
}

export function watchSession(): () => void {
  if (isSatellite()) return noop;

  return $effect.root(() => {
    $effect(() => {
      const kept = tabsStore.tabs
        .map((tab) => ({ id: tab.id, path: tabMeta(tab).path }))
        .filter((entry): entry is { id: number; path: string } => entry.path !== null);

      const paths = kept.map((entry) => entry.path);
      const active = Math.max(
        0,
        kept.findIndex((entry) => entry.id === tabsStore.activeId),
      );

      const next = JSON.stringify({ paths, active });
      if (next === written) return;
      written = next;

      void getPlatform().setSession(paths, active).catch(noop);
    });
  });
}

function noop(): void {}

export function resetSessionWatch(): void {
  written = '';
}
