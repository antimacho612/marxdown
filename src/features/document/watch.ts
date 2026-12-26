import { t } from '@/i18n';
import { getPlatform } from '@/platform';

import { markClean } from './dirty';
import { reloadCurrent } from './open';
import { documentStore } from './store.svelte';

let reloading = false;

/** 読み込み中に届いた変更は、終わった後に読み直す。 */
let missedChange = false;

export function installFileWatch(): void {
  getPlatform().onFileChanged((change) => {
    // 開き直した直後に、前のファイルのイベントが遅れて届くことがある。
    if (change.path !== documentStore.meta?.path) return;

    // NOTE: エディターが一時ファイル経由で置き換えると一時的に削除されるため、読みに行かない。
    if (change.kind === 'removed') return;

    if (documentStore.isDirty) {
      offerReloadChoice();
      return;
    }

    reloadFromDisk();
  });
}

function offerReloadChoice(): void {
  documentStore.notice = {
    level: 'warning',
    message: t.open.changedExternally,
    actions: [
      { label: t.open.reloadAction, run: () => void discardAndReload() },
      { label: t.open.ignoreAction, run: () => (documentStore.notice = null) },
    ],
  };
}

async function discardAndReload(): Promise<void> {
  markClean();
  await reloadCurrent({ status: t.open.reloadedExternal });
}

function reloadFromDisk(): void {
  if (reloading) {
    missedChange = true;
    return;
  }
  reloading = true;
  missedChange = false;

  void reloadCurrent({ status: t.open.reloadedExternal }).finally(() => {
    reloading = false;
    if (missedChange) reloadFromDisk();
  });
}
