/** ファイルツリーを持たないサテライトにも必要なため、遅延チャンクに置かない。 */
import { relocatePath } from '@/lib/path';
import { getPlatform, type Moved } from '@/platform';

import { recentStore } from './recent.svelte';
import { relocateTree } from './tree.svelte';
import { workspace } from './workspace.svelte';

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

  platform.explorer.onEntriesMoved(({ moves, recent }) => {
    recentStore.entries = recent;
    const relocate = relocateBy(moves);
    workspace.relocate(relocate);
    void relocateTree(relocate);
  });

  platform.explorer.onEntriesRemoved(({ recent }) => {
    recentStore.entries = recent;
  });
}
