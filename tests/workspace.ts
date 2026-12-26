import { workspace } from '@/features/workspace';
import { noticeStore } from '@/lib/notices.svelte';

/** 前のテストが開いたタブと通知を片付ける。隣のタブを読み込まないよう、表示中のタブを最後に閉じる。 */
export async function closeAllTabs(): Promise<void> {
  const { active } = workspace;
  const rest = workspace.tabs.filter((tab) => tab !== active);
  await Promise.all(rest.map((tab) => workspace.close(tab.id, { confirm: false, remember: false })));
  if (active) await workspace.close(active.id, { confirm: false, remember: false });
  noticeStore.current = null;
}
