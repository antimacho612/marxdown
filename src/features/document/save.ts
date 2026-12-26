/** NOTE: 保存のたびに `mtimeMs` を更新しないと、次の保存が衝突として拒否される。 */
import { t } from '@/i18n';
import { getPlatform, type Eol, type SaveResult, type WriteRequest } from '@/platform';

import { setDirty } from './dirty';
import { registerSaver } from './discard';
import { effectiveEol, isEolChanged } from './eol';
import { describeOpenError, openPath } from './open';
import { documentStore, notifyStatus, type StoredMeta } from './store.svelte';
import {
  captureText,
  isShownDocumentClosed,
  isStillShown,
  isTextUnchanged,
  rebaseDocumentText,
  relabelDocumentText,
  syncDocumentText,
  type TextSnapshot,
} from './text';

// `open.ts` がこのモジュールを import すると循環するため、こちらから登録する。
registerSaver(() => saveCurrent());

/** 保存を待つ間に表示が別のタブへ移った文書の、保存の結果。`key` と `from` は保存を始めた時点のタブとパス。 */
export interface BackgroundSave {
  key: number;
  from: string | null;
  content: string;
  saved: Pick<StoredMeta, 'path' | 'mtimeMs' | 'size' | 'eol'>;
}

let notifyBackgroundSave: ((save: BackgroundSave) => void) | null = null;

export function registerBackgroundSave(notify: (save: BackgroundSave) => void): void {
  notifyBackgroundSave = notify;
}

/** 保存を始めた時点の文書。書き込みを待つ間に、編集も別の文書への切り替えもできるため控えておく。 */
interface SaveTicket {
  meta: StoredMeta;
  text: TextSnapshot;
  eol: Eol;
  eolSource: string | null;
}

function takeTicket(): SaveTicket | null {
  const meta = documentStore.meta;
  // タブを閉じて次の文書を読み込んでいる間は、本文が既に無い。
  if (meta === null || isShownDocumentClosed()) return null;
  return {
    meta,
    text: captureText(),
    eol: effectiveEol() ?? meta.eol,
    eolSource: isEolChanged() ? null : meta.path,
  };
}

/**
 * 内容が同じならディスク上のバイト列は変わらないため、ダーティでなくても保存する。
 *
 * @returns 書き込めたら `true`。待つ間の編集が残っていれば、`true` でもダーティのままである。
 */
export async function saveCurrent(): Promise<boolean> {
  const ticket = takeTicket();
  if (ticket === null) return false;

  if (ticket.meta.path === null) return saveAs();

  return writeTo(ticket, ticket.meta.path, ticket.meta.mtimeMs);
}

export async function saveAs(): Promise<boolean> {
  const asked = takeTicket();
  if (asked === null) return false;

  const target = await getPlatform().pickSavePath(asked.meta.path ?? '');
  if (target === null || !isStillShown(asked.text)) return false;

  const ticket = takeTicket();
  if (ticket === null || !(await writeTo(ticket, target, null))) return false;

  await showSavedAs(ticket, target);
  return true;
}

/**
 * 保存先のファイルを開いている状態にする。
 * 読み直すことで、正規化済みのパスと実際の mtime が得られる。
 * 保存中の編集が残っている場合は読み直さず、文書のパスだけを付け替える。
 */
async function showSavedAs(ticket: SaveTicket, target: string): Promise<void> {
  if (!isStillShown(ticket.text)) return;

  if (!documentStore.isDirty) {
    await openPath(target, {
      resetScroll: false,
      history: false,
      inPlace: true,
      onEdited: () => {},
    });
  }

  const shown = ticket.text.document;
  if (shown === null || !isStillShown(ticket.text) || ticket.meta.path === target) return;
  relabelDocumentText(shown.key, target);
  void getPlatform()
    .watchPath(target)
    .catch(() => {});
}

/** 書き込み中の保存。値は書き込んだ後の mtime で、失敗したら `null` になる。 */
const writing = new Map<string, Promise<number | null>>();

/**
 * 同じパスへの保存は 1 件ずつ行い、前の保存の mtime を引き継ぐ。
 * 引き継がないと、続けて保存したときに自分の書き込みを外部の変更と判定する。
 */
async function writeTo(ticket: SaveTicket, path: string, expected: number | null): Promise<boolean> {
  const previous = writing.get(path);
  const current = write(ticket, path, expected, previous);
  writing.set(path, current);
  try {
    return (await current) !== null;
  } finally {
    if (writing.get(path) === current) writing.delete(path);
  }
}

async function write(
  ticket: SaveTicket,
  path: string,
  expected: number | null,
  previous: Promise<number | null> | undefined,
): Promise<number | null> {
  const written = (await previous) ?? null;

  const request: WriteRequest = {
    path,
    content: ticket.text.content,
    eol: ticket.eol,
    eolSource: ticket.eolSource,
    bom: ticket.meta.bom,
    encoding: ticket.meta.encoding,
    expectedMtimeMs: expected === null ? null : (written ?? expected),
  };

  let result: SaveResult;
  try {
    result = await getPlatform().writeDocument(request);
  } catch (e) {
    documentStore.notice = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, path)}` };
    return null;
  }

  if (result.status === 'conflict') {
    offerConflictChoice(ticket, path, result.diskMtimeMs);
    return null;
  }

  applySaved(ticket, { path, mtimeMs: result.mtimeMs, size: result.size, eol: ticket.eol });
  return result.mtimeMs;
}

/** NOTE: 待つ間に編集できるため、ダーティは書き込んだ版からの変化で決める。 */
function applySaved(ticket: SaveTicket, saved: BackgroundSave['saved']): void {
  const meta = documentStore.meta;
  if (meta === null || !isStillShown(ticket.text)) {
    const key = ticket.text.document?.key;
    rebaseDocumentText(ticket.text);
    if (key !== undefined) {
      notifyBackgroundSave?.({ key, from: ticket.meta.path, content: ticket.text.content, saved });
    }
    return;
  }

  // 待つ間に改行コードの指定が変わっていれば、その指定を残す。
  const eol = effectiveEol();
  const unchanged = isTextUnchanged(ticket.text);

  // NOTE: `eol` を更新しないと、変換の指定を破棄した時点で表示が古い改行コードへ戻る。
  documentStore.meta = { ...meta, ...saved };
  documentStore.eolOverride = eol === saved.eol ? null : eol;
  if (unchanged) syncDocumentText();
  else rebaseDocumentText(ticket.text);
  setDirty(!unchanged);
}

/**
 * データの消失に関わる選択のため、自動で消えない通知で尋ねる。
 * 表示が別の文書へ移っていれば、どの文書への操作かを画面から判断できないため、選択肢を出さない。
 */
function offerConflictChoice(ticket: SaveTicket, path: string, diskMtimeMs: number): void {
  if (!isStillShown(ticket.text)) {
    documentStore.notice = { level: 'warning', message: `${t.save.conflict}: ${path}` };
    return;
  }

  documentStore.notice = {
    level: 'warning',
    message: t.save.conflict,
    actions: [
      {
        label: t.save.overwrite,
        run: () => void overwrite(ticket, path, diskMtimeMs),
      },
      {
        label: t.save.reloadInstead,
        run: () => void discardAndReload(ticket, path),
      },
    ],
  };
}

async function overwrite(asked: SaveTicket, path: string, diskMtimeMs: number): Promise<void> {
  if (!isStillShown(asked.text)) return;
  const ticket = takeTicket();
  if (ticket !== null) await writeTo(ticket, path, diskMtimeMs);
}

async function discardAndReload(asked: SaveTicket, path: string): Promise<void> {
  if (!isStillShown(asked.text)) return;
  const outcome = await openPath(path, {
    resetScroll: false,
    remember: false,
    history: false,
    confirm: false,
    inPlace: true,
  });
  if (outcome !== null && outcome !== 'superseded') notifyStatus(t.open.reloadedExternal);
}

/** NOTE: 保存に失敗した場合と、保存中の編集が残っている場合は終了しない（N-REL-01）。 */
export async function saveThenQuit(): Promise<void> {
  const saved = await saveCurrent();
  if (!saved || documentStore.isDirty) return;
  await getPlatform().quitApp();
}

export async function saveThenCloseWindow(): Promise<void> {
  const saved = await saveCurrent();
  if (!saved || documentStore.isDirty) return;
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
