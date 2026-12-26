import { documentStore } from '@/features/document';
import { loadUpdateMessages, tUpdate } from '@/i18n/update';
import { noticeStore } from '@/lib/notices.svelte';
import { getPlatform, type UpdateInfo } from '@/platform';

export async function notifyAvailable(info: UpdateInfo): Promise<void> {
  await loadUpdateMessages();
  if (noticeStore.current === null) showAvailable(info);
}

const RELEASES_URL = 'https://github.com/antimacho612/marxdown/releases';

/** TODO: macOS / Linux のプレビューが終わったら、`src-tauri/src/update.rs` の `ENABLED` と同時にこの分岐を外す（ADR-0028 §3.8）。 */
export async function checkForUpdates(): Promise<void> {
  await loadUpdateMessages();
  if (getPlatform().lifecycle.getBootstrap()?.platform !== 'windows') {
    noticeStore.current = {
      level: 'info',
      message: tUpdate.manual,
      actions: [{ label: tUpdate.openReleases, run: () => void getPlatform().shell.openExternal(RELEASES_URL) }],
    };
    return;
  }
  try {
    const info = await getPlatform().shell.checkUpdate();
    if (info) {
      showAvailable(info);
    } else {
      documentStore.statusMessage = tUpdate.upToDate;
    }
  } catch (error) {
    console.warn('[marxdown] 更新の確認に失敗した', error);
    noticeStore.current = { level: 'error', message: tUpdate.checkFailed };
  }
}

function showAvailable(info: UpdateInfo): void {
  noticeStore.current = {
    level: 'info',
    message: tUpdate.available(info.version),
    actions: [
      { label: tUpdate.install, run: () => void install() },
      { label: tUpdate.notes, run: () => void getPlatform().shell.openExternal(info.notesUrl) },
    ],
  };
}

/** NOTE: Windows では更新を始めた時点でプロセスが終わり、ここへ戻らない。 */
async function install(): Promise<void> {
  noticeStore.current = { level: 'info', message: tUpdate.downloading };
  try {
    const refusal = await getPlatform().shell.installUpdate();
    if (refusal === 'dirty') {
      noticeStore.current = {
        level: 'warning',
        message: tUpdate.dirty,
        actions: [{ label: tUpdate.install, run: () => void install() }],
      };
    } else {
      noticeStore.current = null;
      documentStore.statusMessage = tUpdate.upToDate;
    }
  } catch (error) {
    console.warn('[marxdown] 更新の適用に失敗した', error);
    noticeStore.current = { level: 'error', message: tUpdate.installFailed };
  }
}
