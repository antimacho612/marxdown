/** ファイルツリーを持たないサテライトにも必要なため、遅延チャンクに置かない。 */
import { recentStore } from '@/features/document';
import { relocatePath } from '@/lib/path';
import { getPlatform, type Moved } from '@/platform';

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

export function installEntryWatch(): () => void {
  const { explorer } = getPlatform();

  const stopMoved = explorer.onEntriesMoved(({ moves, recent }) => {
    recentStore.entries = recent;
    const relocate = relocateBy(moves);
    workspace.relocate(relocate);
    void relocateTree(relocate);
  });

  const stopRemoved = explorer.onEntriesRemoved(({ recent }) => {
    recentStore.entries = recent;
  });

  return () => {
    stopMoved();
    stopRemoved();
  };
}
