/** NOTE: 保存のたびに `mtimeMs` を更新しないと、次の保存が衝突として拒否される。 */
import { t } from '@/i18n';
import { getPlatform, type Eol, type SaveResult, type WriteRequest } from '@/platform';

import { markClean } from './dirty';
import { registerSaver } from './discard';
import { effectiveEol } from './eol';
import { describeOpenError, openPath } from './open';
import { documentStore, notifyStatus } from './store.svelte';
import { getDocumentText } from './text';

// `open.ts` がこのモジュールを import すると循環するため、こちらから登録する。
registerSaver(() => saveCurrent());

/** 内容が同じならディスク上のバイト列は変わらないため、ダーティでなくても保存する。 */
export async function saveCurrent(): Promise<boolean> {
  const meta = documentStore.meta;
  if (meta === null) return false;

  if (meta.path === null) return saveAs();

  return writeTo(meta.path, meta.mtimeMs);
}

export async function saveAs(): Promise<boolean> {
  const meta = documentStore.meta;
  if (meta === null) return false;

  const target = await getPlatform().pickSavePath(meta.path ?? '');
  if (target === null) return false;

  const saved = await writeTo(target, null);
  if (!saved) return false;

  await openPath(target, { resetScroll: false, history: false });
  return true;
}

async function writeTo(path: string, expected: number | null): Promise<boolean> {
  const meta = documentStore.meta;
  if (meta === null) return false;

  const eol = effectiveEol() ?? meta.eol;

  const request: WriteRequest = {
    path,
    content: getDocumentText(),
    eol,
    bom: meta.bom,
    encoding: meta.encoding,
    expectedMtimeMs: expected,
  };

  let result: SaveResult;
  try {
    result = await getPlatform().writeDocument(request);
  } catch (e) {
    documentStore.notice = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, path)}` };
    return false;
  }

  if (result.status === 'conflict') {
    offerConflictChoice(path, result.diskMtimeMs);
    return false;
  }

  applySaved(path, result.mtimeMs, result.size, eol);
  return true;
}

function applySaved(path: string, mtimeMs: number, size: number, eol: Eol): void {
  const meta = documentStore.meta;
  if (meta === null) return;

  // NOTE: `eol` を更新しないと、`markClean()` が変換の指定を破棄した時点で表示が古い改行コードへ戻る。
  documentStore.meta = { ...meta, path, mtimeMs, size, eol };
  markClean();
}

/** データの消失に関わる選択のため、自動で消えない通知で尋ねる。 */
function offerConflictChoice(path: string, diskMtimeMs: number): void {
  documentStore.notice = {
    level: 'warning',
    message: t.save.conflict,
    actions: [
      {
        label: t.save.overwrite,
        run: () => void writeTo(path, diskMtimeMs),
      },
      {
        label: t.save.reloadInstead,
        run: () => void discardAndReload(path),
      },
    ],
  };
}

async function discardAndReload(path: string): Promise<void> {
  markClean();
  const outcome = await openPath(path, { resetScroll: false, remember: false, history: false });
  if (outcome) notifyStatus(t.open.reloadedExternal);
}

/** NOTE: 保存に失敗した場合は終了しない（N-REL-01）。 */
export async function saveThenQuit(): Promise<void> {
  const saved = await saveCurrent();
  if (!saved) return;
  await getPlatform().quitApp();
}

export async function saveThenCloseWindow(): Promise<void> {
  const saved = await saveCurrent();
  if (!saved) return;
  await getPlatform().closeWindow();
}

export async function saveSafely(): Promise<void> {
  try {
    await saveCurrent();
  } catch (e) {
    documentStore.notice = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, '')}` };
  }
}

export async function saveAsSafely(): Promise<void> {
  try {
    await saveAs();
  } catch (e) {
    documentStore.notice = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, '')}` };
  }
}
