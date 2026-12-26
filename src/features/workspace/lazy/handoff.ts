import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { getPlatform, type TabArrival } from '@/platform';

import { handOff, takeTabTransfer, type TabTransfer } from '../new-window';
import { workspace } from '../workspace.svelte';

export { tabDrag } from './tab-drag';

export async function moveTabToWindow(id: number, target: string): Promise<boolean> {
  return handOff(id, async (handoff) => {
    try {
      await getPlatform().windows.sendTabToWindow(target, handoff);
      return true;
    } catch {
      noticeStore.current = { level: 'error', message: t.window.moveFailed };
      return false;
    }
  });
}

export async function receiveTab(arrival: TabArrival): Promise<boolean> {
  if (arrival.transfer === null) return workspace.openPaths(arrival.paths);

  const transfer = await takeTabTransfer(arrival.transfer);
  return transfer === null ? false : adopt(transfer);
}

async function adopt(transfer: TabTransfer): Promise<boolean> {
  const { path } = transfer.meta;
  const same = path === null ? undefined : workspace.tabs.find((tab) => tab.meta.path === path);

  const opened = await workspace.openPayload(
    { ...transfer.meta, content: transfer.text },
    {
      scrollTop: transfer.scrollTop,
      remember: false,
      unsaved: { textDirty: transfer.dirty, eolOverride: transfer.eolOverride },
    },
  );
  if (!opened) return false;

  if (same !== undefined && !same.isDirty) await workspace.close(same.id, { confirm: false, remember: false });
  return true;
}
