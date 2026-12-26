import { saveCurrent } from '@/features/document';
import { getPlatform } from '@/platform';

import { isShown, workspace } from './workspace.svelte';

/** 終了や更新の前に確認するのは Rust 側のため、表示していないタブも含めた状態を伝える（N-REL-01）。 */
export function watchUnsaved(): () => void {
  let reported = false;

  return $effect.root(() => {
    $effect(() => {
      const unsaved = workspace.tabs.some((tab) => tab.isDirty);
      if (unsaved === reported) return;
      reported = unsaved;
      void getPlatform().lifecycle.setDirty(unsaved);
    });
  });
}

export async function saveThenQuit(): Promise<void> {
  if (await saveAllTabs()) await getPlatform().lifecycle.quitApp();
}

export async function saveThenCloseWindow(): Promise<void> {
  if (await saveAllTabs()) await getPlatform().windows.closeWindow();
}

/** 保存先を尋ねる文書が分かるように、1 枚ずつ表示してから保存する。1 枚でも未保存のまま残れば `false` を返す。 */
async function saveAllTabs(): Promise<boolean> {
  let next = nextUnsaved();
  while (next !== undefined) {
    const { id } = next;
    // eslint-disable-next-line no-await-in-loop -- 表示できるタブは 1 枚だけのため、直列に処理する
    if (workspace.activeId !== id && !(await workspace.activate(id))) return false;
    // 読み込みの途中では、別のタブの本文が表示されている。
    if (!isShown(next)) return false;
    // eslint-disable-next-line no-await-in-loop -- 同上
    if (!(await saveCurrent()) || next.isDirty) return false;
    next = nextUnsaved();
  }

  // NOTE: `watchUnsaved` の通知は遅れて届くため、待たずに閉じると確認が再び表示される。
  await getPlatform().lifecycle.setDirty(false);
  return true;
}

function nextUnsaved() {
  const active = workspace.active;
  if (active !== null && active.isDirty) return active;
  return workspace.tabs.find((tab) => tab.isDirty);
}
