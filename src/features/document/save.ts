/**
 * 保存（F-EDIT-02, 03, 14 / N-REL-01, 02）。
 *
 * 原子的書き込み・衝突検知・EOL/BOM の復元は Rust 側（`src-tauri/src/document/`）が済ませてあるため、ここの責務は WriteRequest の組み立て・結果の通知・`expectedMtimeMs` の更新の 3 つだけである。
 * mtime の更新を忘れると、外部の変更が無くても 2 回目の保存が必ず衝突として拒否される。
 * ダーティ状態は `dirty.ts` にある（依存の向きが違うため）。
 */
import { t } from '@/i18n';
import { getPlatform, type Eol, type SaveResult, type WriteRequest } from '@/platform';

import { setDirty } from './dirty';
import { registerSaver } from './discard';
import { effectiveEol } from './eol';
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

// 「保存してから別の文書へ移る」の実体を登録する（`discard.ts`）。
// こちらから登録するのは、`open.ts` がこのモジュールを import すると循環するためである。
registerSaver(() => saveCurrent());

/** 保存を待つ間に表示が別のタブへ移った文書の、保存の結果。 */
export interface BackgroundSave {
  /** 保存を始めた時点のタブ。 */
  key: number;
  /** 保存を始めた時点のパス。 */
  from: string | null;
  /** 書き込んだ本文。 */
  content: string;
  saved: Pick<StoredMeta, 'path' | 'mtimeMs' | 'size' | 'eol'>;
}

let notifyBackgroundSave: ((save: BackgroundSave) => void) | null = null;

/** 背後へ移った文書の保存の結果を受け取る先を登録する（`features/workspace`）。 */
export function registerBackgroundSave(notify: (save: BackgroundSave) => void): void {
  notifyBackgroundSave = notify;
}

/** 保存を始めた時点の文書。書き込みを待つ間に、編集も別の文書への切り替えもできるため控えておく。 */
interface SaveTicket {
  meta: StoredMeta;
  text: TextSnapshot;
  eol: Eol;
}

function takeTicket(): SaveTicket | null {
  const meta = documentStore.meta;
  // タブを閉じて次の文書を読み込んでいる間は、本文が既に無い。
  if (meta === null || isShownDocumentClosed()) return null;
  // ステータスバーで変換を選んでいれば、その改行コードで書き戻す（`document/eol.ts`）。
  // 選んでいなければ読み込み時のままにする（N-CMP-03）。
  return { meta, text: captureText(), eol: effectiveEol() ?? meta.eol };
}

/**
 * 保存する（`Ctrl+S`）。
 *
 * 何も開いていなければ何もしない。
 * ダーティでなくても保存するのは、操作しても反応が無い状態を避けるためである（内容が同じならディスク上のバイト列は変わらない）。
 *
 * @returns 書き込めたら `true`。待つ間の編集が残っていれば、`true` でもダーティのままである。
 */
export async function saveCurrent(): Promise<boolean> {
  const ticket = takeTicket();
  if (ticket === null) return false;

  // まだ一度も保存していない文書（`Ctrl+N` / `document/new.ts`）には保存先が無い。
  // `Ctrl+S` で保存先を尋ねるのは一般的なエディターと同じ挙動である（Familiar）。
  if (ticket.meta.path === null) return saveAs();

  return writeTo(ticket, ticket.meta.path, ticket.meta.mtimeMs);
}

/**
 * 名前を付けて保存（`Ctrl+Shift+S` / F-EDIT-02）。
 *
 * 保存先はまだ存在しないことがあるため、`expectedMtimeMs` には `null` を送る。
 * 既存のファイルを選んだ場合は衝突として返る（Rust 側の `write`）。
 * これは意図した挙動で、選んだファイルの内容を破棄してよいかは確認する価値がある。
 */
export async function saveAs(): Promise<boolean> {
  const asked = takeTicket();
  if (asked === null) return false;

  // 無題の文書には既定の保存先が無い。プラットフォーム側が既定の場所を選ぶ。
  const target = await getPlatform().pickSavePath(asked.meta.path ?? '');
  if (target === null || !isStillShown(asked.text)) return false;

  const ticket = takeTicket();
  if (ticket === null || !(await writeTo(ticket, target, null))) return false;

  await showSavedAs(ticket, target);
  return true;
}

/**
 * 保存先のファイルを開いている状態にする。
 *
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
 * 実際に書く。衝突したら通知バーで選ばせる。
 *
 * `expected` が `null` なら新規作成として扱う（既存があれば衝突になる）。
 *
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
    // メモリ上は常に LF である。ディスクへ書き戻すときに `eol` と `bom` を使う（F-EDIT-14）。
    content: ticket.text.content,
    eol: ticket.eol,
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

/**
 * 保存できた事実を反映する。
 *
 * `mtimeMs` の更新が要点である（モジュール冒頭のコメントを参照）。
 * `size` も併せて更新するのは、ステータスバーが古い値を表示したままにならないようにするためである。
 *
 * ダーティは、書き込んだ版からの変化で決める。
 */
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

  // `eol` も更新する。変換して保存した場合、ディスク上の改行コードは新しいほうになっている。
  // 更新しないと、変換の指定を破棄した時点でステータスバーの表示が古い改行コードへ戻る。
  documentStore.meta = { ...meta, ...saved };
  documentStore.eolOverride = eol === saved.eol ? null : eol;
  if (unchanged) syncDocumentText();
  else rebaseDocumentText(ticket.text);
  setDirty(!unchanged);
}

/**
 * 衝突したときの選択。
 * 「保存できませんでした: 別のプロセスが変更しています」+ 上書き / 再読み込み、を消えない通知として出す。
 * データ消失に直結する選択なので、3 秒で消えて「無かったこと」になってはいけない。
 *
 * 表示が別の文書へ移っていれば選択肢は出さない。どの文書への操作かを画面から判断できないためである。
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
        // ディスク上の mtime を `expected` に設定し直して書き込む。
        // この選択が上書きの承諾にあたる。
        run: () => void overwrite(ticket, path, diskMtimeMs),
      },
      {
        label: t.save.reloadInstead,
        // 編集内容は失われる。
        // それを了解したうえで選ぶための選択肢であり、選ばなければ何も起きない（通知は消えない）。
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

/**
 * 「保存して終了」（F-EDIT-03 / `close.rs` の `ask_then_quit`）。
 *
 * 保存に失敗した場合と、保存中の編集が残っている場合は終了しない。
 * ダーティのままであるため、もう一度 `quitApp()` を呼んでも同じ確認が表示される。
 * 失敗を無視して終了する経路を作らないことが要件そのものである（N-REL-01）。
 */
export async function saveThenQuit(): Promise<void> {
  const saved = await saveCurrent();
  if (!saved || documentStore.isDirty) return;
  await getPlatform().quitApp();
}

/**
 * 「保存して閉じる」（F-OPEN-06 / `close.rs` の `ask_then_close`）。
 *
 * `saveThenQuit` と同じ構造で、保存した後の行き先だけが違う。
 * 他にウィンドウが残っているときの `✕` がここへ来る。
 * 保存に失敗した場合と、保存中の編集が残っている場合は閉じない（N-REL-01）。
 */
export async function saveThenCloseWindow(): Promise<void> {
  const saved = await saveCurrent();
  if (!saved || documentStore.isDirty) return;
  await getPlatform().closeWindow();
}

/** 保存の失敗を通知に出すためのラッパー。メニューとキーの両方から呼ばれる。 */
export async function saveSafely(): Promise<void> {
  try {
    await saveCurrent();
  } catch (e) {
    documentStore.notice = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, '')}` };
  }
}

/** `saveAs` の失敗を通知に出すためのラッパー。 */
export async function saveAsSafely(): Promise<void> {
  try {
    await saveAs();
  } catch (e) {
    documentStore.notice = { level: 'error', message: `${t.save.failed}: ${describeOpenError(e, '')}` };
  }
}
