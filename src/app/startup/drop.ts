import { setTreeRoot, treeDropHandler } from '@/features/explorer';
import { openLeftPane } from '@/features/panes';
import { isSatellite } from '@/features/view';
import { workspace } from '@/features/workspace';
import type { Platform } from '@/platform';

/** NOTE: ドラッグ中は `over` が毎フレーム発火するため、Svelte を通さない。 */
export function installDrop({ explorer, windows }: Pick<Platform, 'explorer' | 'windows'>): () => void {
  const root = document.documentElement;
  const highlight = (on: boolean): void => {
    if (on) root.dataset['mxDragover'] = 'true';
    else delete root.dataset['mxDragover'];
  };

  const stopFiles = windows.onDragDrop((event) => {
    const tree = treeDropHandler();
    if (event.type === 'over') {
      highlight(tree?.over(event.x, event.y) !== true);
      return;
    }

    highlight(false);
    if (event.type !== 'drop') {
      tree?.leave();
      return;
    }
    if (tree?.drop(event.paths, event.x, event.y) === true) return;

    void openDropped(explorer, event.paths);
  });
  const stopTabs = windows.onTabDragOver(highlight);

  return () => {
    stopFiles();
    stopTabs();
  };
}

/** フォルダかファイルかはフロントから判別できないため、フォルダとして許可を求め、断られたものをファイルとして扱う。 */
async function openDropped(explorer: Platform['explorer'], paths: readonly string[]): Promise<void> {
  const files: string[] = [];
  for (const path of paths) {
    if (isSatellite()) {
      files.push(path);
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop -- 基点は 1 つしか持てず、後に落としたフォルダが勝つ順序を保つ
      const folder = await explorer.openDroppedFolder(path);
      // eslint-disable-next-line no-await-in-loop -- 同上
      await setTreeRoot(folder);
      openLeftPane();
    } catch {
      files.push(path);
    }
  }
  if (files.length > 0) await workspace.openPaths(files);
}
