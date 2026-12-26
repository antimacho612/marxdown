/** NOTE: 保存のたびに `mtimeMs` を更新しないと、次の保存が衝突として拒否される。 */
import { t } from '@/i18n';
import { describeOpenError } from '@/i18n/describe-error';
import { noticeStore } from '@/lib/notices.svelte';
import { statusMessage } from '@/lib/status-message.svelte';
import { getPlatform, type Eol, type SaveResult, type WriteRequest } from '@/platform';

import type { DocumentSession, StoredMeta } from './document-session.svelte';
import { canReread, isOpened, readAndOpen, rereadOptions, type OpenResult } from './load';
import { shown } from './shown.svelte';
import {
  captureText,
  isStillOpen,
  isStillShown,
  isTextUnchanged,
  rebaseDocumentText,
  relabelDocument,
  syncDocumentText,
  type TextSnapshot,
} from './text';

/** 保存を始めた時点の文書。書き込みを待つ間に、編集も別の文書への切り替えもできるため控えておく。 */
interface SaveTicket {
  meta: StoredMeta;
  text: TextSnapshot;
  eol: Eol;
  eolSource: string | null;
}

function takeTicket(): SaveTicket | null {
  const { session } = shown;
  const { meta } = session;
  // タブを閉じて次の文書を読み込んでいる間は、本文が既に無い。
  if (meta === null || session.closed) return null;
  return {
    meta,
    text: captureText(),
    eol: session.eol ?? meta.eol,
    eolSource: session.eolOverride === null ? meta.path : null,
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

  const target = await getPlatform().files.pickSavePath(asked.meta.path ?? '');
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

  const { session } = ticket.text;
  if (!shown.session.isDirty && canReread(session)) {
    await readAndOpen(session, target, { ...rereadOptions(session), remember: true }, () => null);
  }

  if (!isStillShown(ticket.text) || ticket.meta.path === target) return;
  relabelDocument(ticket.text.session, target);
  void getPlatform()
    .files.watchPath(target)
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
    result = await getPlatform().files.writeDocument(request);
  } catch (e) {
    noticeStore.current = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, path)}` };
    return null;
  }

  if (result.status === 'conflict') {
    offerConflictChoice(ticket, path, result.diskMtimeMs);
    return null;
  }

  applySaved(ticket, { path, mtimeMs: result.mtimeMs, size: result.size, eol: ticket.eol });
  return result.mtimeMs;
}

/** NOTE: 待つ間に編集も切り替えもできるため、ダーティは書き込んだ版からの変化で決める。 */
function applySaved(ticket: SaveTicket, saved: Pick<StoredMeta, 'path' | 'mtimeMs' | 'size' | 'eol'>): void {
  const { session, content } = ticket.text;
  if (session.meta === null || !isStillOpen(ticket.text)) return;

  // 待つ間に改行コードの指定が変わっていれば、その指定を残す。
  const eol = session.eolOverride ?? session.meta.eol;
  // NOTE: `eol` を更新しないと、変換の指定を破棄した時点で表示が古い改行コードへ戻る。
  session.meta = { ...session.meta, ...saved };
  session.eolOverride = eol === saved.eol ? null : eol;

  if (isStillShown(ticket.text)) {
    const unchanged = isTextUnchanged(ticket.text);
    if (unchanged) syncDocumentText();
    else rebaseDocumentText(ticket.text);
    session.textDirty = !unchanged;
    return;
  }

  rebaseDocumentText(ticket.text);
  if (saved.path !== null && saved.path !== ticket.meta.path) relabelDocument(session, saved.path);
  if (session.text !== content) return;
  session.textDirty = false;
  if (session.eolOverride === null) session.text = null;
}

/**
 * データの消失に関わる選択のため、自動で消えない通知で尋ねる。
 * 表示が別の文書へ移っていれば、どの文書への操作かを画面から判断できないため、選択肢を出さない。
 */
function offerConflictChoice(ticket: SaveTicket, path: string, diskMtimeMs: number): void {
  if (!isStillShown(ticket.text)) {
    noticeStore.current = { level: 'warning', message: `${t.save.conflict}: ${path}` };
    return;
  }

  noticeStore.current = {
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
  if (isOpened(await reread(asked.text.session, path))) statusMessage.show(t.open.reloadedExternal);
}

async function reread(session: DocumentSession, path: string): Promise<OpenResult> {
  if (!canReread(session)) return 'superseded';
  return readAndOpen(session, path, rereadOptions(session), async () =>
    (await confirmDiscard()) ? reread(session, path) : null,
  );
}

/**
 * 保存に失敗した場合は `false` を返し、操作を中止させる（N-REL-01）。
 * 尋ねている間に表示が別の文書へ移った場合と、保存中の編集が残っている場合も同じ。
 */
export async function confirmDiscard(): Promise<boolean> {
  if (!shown.session.isDirty) return true;

  const asked = shown.session;
  const choice = await getPlatform().lifecycle.confirmDiscard();
  if (choice === 'cancel' || shown.session !== asked) return false;
  if (choice === 'discard') return true;

  return (await saveCurrent()) && !shown.session.isDirty && shown.session === asked;
}

export async function saveSafely(): Promise<void> {
  try {
    await saveCurrent();
  } catch (e) {
    noticeStore.current = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, '')}` };
  }
}

export async function saveAsSafely(): Promise<void> {
  try {
    await saveAs();
  } catch (e) {
    noticeStore.current = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, '')}` };
  }
}
