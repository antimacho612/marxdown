/** 本文は記録しない（N-CMP-03）。 */
import { isSatellite } from '@/features/view';
import { getPlatform } from '@/platform';

import { insertUnloadedTab, tabMeta, tabsStore } from './tabs.svelte';

let written = '';

/** 表示中のタブ以外は、枠だけを並べて読み込まない。読み込むと表示が一時的に移り、その間に開いたファイルと競合する。 */
export function restoreSession(paths: readonly string[], active: number): void {
  for (const [index, path] of paths.entries()) {
    if (index !== active) insertUnloadedTab(path, index);
  }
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
