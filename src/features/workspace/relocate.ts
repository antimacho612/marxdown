/** ファイルツリーを持たないサテライトにも必要なため、遅延チャンクに置かない。 */
import { relocateHistory } from '@/features/history';
import { relocatePath } from '@/lib/path';
import { getPlatform, type Moved } from '@/platform';

import { recentStore } from './recent.svelte';
import { relocateTabs } from './tabs.svelte';
import { relocateTree } from './tree.svelte';

function relocateBy(moves: readonly Moved[]): (path: string) => string | null {
  return (path) => {
    for (const move of moves) {
      const next = relocatePath(path, move.from, move.to);
      if (next !== null) return next;
    }
    return null;
  };
}

export function installEntryWatch(): void {
  const platform = getPlatform();

  platform.onEntriesMoved(({ moves, recent }) => {
    recentStore.entries = recent;
    const relocate = relocateBy(moves);
    relocateTabs(relocate);
    relocateHistory(relocate);
    void relocateTree(relocate);
  });

  platform.onEntriesRemoved(({ recent }) => {
    recentStore.entries = recent;
  });
}
