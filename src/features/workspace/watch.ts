import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { getPlatform } from '@/platform';

import { reloadCurrent } from './open';
import { shown } from './shown.svelte';

export function installFileWatch(): () => void {
  let isReloading = false;
  /** 読み込み中に届いた変更は、終わった後に読み直す。 */
  let hasMissed = false;

  function reloadFromDisk(): void {
    if (isReloading) {
      hasMissed = true;
      return;
    }
    isReloading = true;
    hasMissed = false;

    void reloadCurrent({ status: t.open.reloadedExternal, onEdited: offerReloadChoice }).finally(() => {
      isReloading = false;
      if (hasMissed) reloadFromDisk();
    });
  }

  return getPlatform().files.onFileChanged((change) => {
    // 開き直した直後に、前のファイルのイベントが遅れて届くことがある。
    if (change.path !== shown.session.meta?.path) return;

    // NOTE: エディターが一時ファイル経由で置き換えると一時的に削除されるため、読みに行かない。
    if (change.kind === 'removed') return;

    if (shown.session.isDirty) {
      offerReloadChoice();
      return;
    }

    reloadFromDisk();
  });
}

function offerReloadChoice(): void {
  noticeStore.current = {
    level: 'warning',
    message: t.open.changedExternally,
    actions: [
      { label: t.open.reloadAction, run: () => void discardAndReload() },
      { label: t.open.ignoreAction, run: () => (noticeStore.current = null) },
    ],
  };
}

async function discardAndReload(): Promise<void> {
  await reloadCurrent({ status: t.open.reloadedExternal, confirm: false });
}
