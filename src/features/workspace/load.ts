/** 履歴やスクロール位置の扱いが入口ごとに分かれないよう、文書を開く処理はすべてここを通す。破棄してよいかは尋ねない。 */
import { previewSurface, type Landing } from '@/features/preview';
import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { describeOpenError } from '@/i18n/describe-error';
import { errorKind } from '@/lib/error';
import { noticeStore, type NoticeAction } from '@/lib/notices.svelte';
import { dirOf } from '@/lib/path';
import { mark } from '@/lib/trace';
import { headOf } from '@/markdown/head';
import { getPlatform, type DocumentPayload, type Encoding } from '@/platform';

import type { DocumentSession, UnsavedState } from './document-session.svelte';
import { liveRender, publishText } from './live';
import { navigation } from './navigation';
import { getParseOptions, getParser } from './parser';
import { forgetRecent, rememberRecent } from './recent.svelte';
import { shown, toMeta, type StoredPayload } from './shown.svelte';
import { captureText, getDocumentText, isTextUnchanged, restoreUnsaved, showDocument } from './text';

export interface LoadOptions {
  startedAt?: number;
  /** 省略すると、スクロール位置を変えない。 */
  scrollTop?: number;
  remember?: boolean;
  anchor?: string;
  history?: boolean;
  /** 開いた直後に戻す未保存の状態。省略すると、ディスクと一致した状態から始める。 */
  unsaved?: UnsavedState;
  trace?: boolean;
  encoding?: Encoding;
  betweenParseAndPaint?: () => void;
}

export interface OpenOutcome {
  parseMs: number;
  paintMs: number;
  blocks: number;
}

/**
 * 開く操作の結果。
 * `null` は失敗か取り消しである。
 * `'superseded'` は、完了を待つ間に別の文書を開く操作が始まり、結果を破棄したことを表す。
 */
export type OpenResult = OpenOutcome | 'superseded' | null;

export function isOpened(result: OpenResult): result is OpenOutcome {
  return result !== null && result !== 'superseded';
}

/** `session` に文書を入れて表示する。 */
export async function openDocument(
  session: DocumentSession,
  payload: StoredPayload,
  options: LoadOptions = {},
): Promise<OpenResult> {
  const startedAt = options.startedAt ?? performance.now();
  const { content } = payload;
  const parseOptions = getParseOptions({ reloadThemes: true });
  const landing: Landing = {
    ...(options.scrollTop !== undefined && { scrollTop: options.scrollTop }),
    ...(options.anchor !== undefined && { anchor: options.anchor }),
  };
  const head = (landing.scrollTop ?? 0) === 0 && landing.anchor === undefined ? headOf(content) : null;

  // シェルの描画と重ねるため、パースを先に開始してから待つ。
  traceMark(options, 'T6', `${content.length} chars`);
  const parser = getParser();
  const parsing = parser.parse(head ?? content, parseOptions);

  const isShown = navigation.commit();
  stashShown(session);
  recordReplacement(session, payload, options);

  if (options.history !== false && payload.path !== null) session.history.push(payload.path, scrollTopOf(session));
  if (options.scrollTop !== undefined) session.scrollTop = options.scrollTop;

  const meta = toMeta(payload);
  session.meta = meta;

  // NOTE: エディターがマウントされていると Monaco への書き込みを伴うため、パースの開始後に置く。
  showDocument(session, content);

  // 開き直しでもここを通るので、再読み込み後にダーティが残らない（F-EDIT-03）。
  restoreUnsaved(session, options.unsaved ?? { textDirty: false, eolOverride: null });
  const isUnedited = liveRender.whileUnedited();

  options.betweenParseAndPaint?.();

  try {
    const first = await parsing;
    if (!isShown()) return 'superseded';
    traceMark(options, 'T7', `${first.blocks.length} blocks, parse=${first.parseMs.toFixed(1)}ms`);

    if (head === null) session.seen.attach(content, first.blocks);
    const baseDir = dirOf(payload.path ?? '');
    let rendered = await previewSurface.render(first, { mode: 'replace', owner: session, baseDir, landing });
    if (!isShown()) return 'superseded';
    // `null` は、待つ間の編集が先に描画されたことを表す。文書は開けているため、残りの手順は続ける。
    const paintMs = (rendered?.paintedAt ?? performance.now()) - startedAt;

    if (head === null) publishText(first);
    const notice = rendered?.notice ?? null;
    noticeStore.current = notice === null ? null : { level: 'warning', message: notice };

    await rendered?.framed;
    if (!isShown()) return 'superseded';
    traceMark(options, 'T8');

    let parsed = first;
    if (head !== null) {
      // フレームのコールバックの中では、まだ画面に表示されていない。
      await nextTask();
      parsed = await parser.parse(content, parseOptions);
      if (!isShown()) return 'superseded';
      session.seen.attach(content, parsed.blocks);
      rendered = await previewSurface.render(parsed, { mode: 'extend', owner: session, baseDir });
      if (!isShown()) return 'superseded';
      publishText(parsed);
    }

    // NOTE: 手前に置くと、アウトラインの描画が T8 までの時間に加算される。
    shown.outline = parsed.outline;

    const outcome: OpenOutcome = { parseMs: parsed.parseMs, paintMs, blocks: parsed.blocks.length };
    shown.stats = outcome;

    if (options.trace === true) {
      void rendered?.done.then((done) => {
        if (done) mark('T8-all', `${(performance.now() - startedAt).toFixed(1)}ms`);
        return done;
      });
    }

    // 描画を待つ間の編集は、いま描画した内容に含まれていない。
    if (!isUnedited()) void liveRender.renderNow();

    if (payload.path !== null) {
      if (options.remember !== false) void rememberRecent(payload.path);
      void watch(payload.path);
    }

    return outcome;
  } catch {
    if (!isShown()) return 'superseded';
    noticeStore.current = { level: 'error', message: t.error.renderFailed };
    return null;
  }
}

/**
 * ファイルを読み込んで表示する。
 * @param onEdited 読み込みを待つ間に、置き換える文書が編集されたときに呼ぶ。呼ぶ時点で、読み込んだ内容は破棄している。
 */
export async function readAndOpen(
  session: DocumentSession,
  path: string,
  options: LoadOptions,
  onEdited: () => OpenResult | Promise<OpenResult>,
): Promise<OpenResult> {
  const startedAt = options.startedAt ?? performance.now();
  const isLatest = navigation.begin(session);
  const before = captureText();
  const eolBefore = shown.session.eolOverride;

  let payload: DocumentPayload;
  try {
    payload = await getPlatform().files.readDocument(path, options.encoding);
  } catch (e) {
    if (!isLatest()) return 'superseded';
    navigation.cancel();
    const kind = errorKind(e);
    const missing = kind === 'not-found';
    noticeStore.current = {
      level: 'error',
      message: describeOpenError(e, path) + (missing ? t.error.removedFromRecent : ''),
      ...(kind === 'binary' && { actions: externalOpenActions(path) }),
    };
    if (missing) void forgetRecent(path);
    return null;
  }

  if (!isLatest()) return 'superseded';

  // 読み込みを待つ間の編集は、尋ねずに破棄しない（F-EDIT-03）。
  // 別のタブへ開く場合は、表示中の文書がタブとして残るため対象外である。
  const edited = shown.session.eolOverride !== eolBefore || !isTextUnchanged(before);
  if (edited && isReplacing(session)) {
    navigation.cancel();
    return onEdited();
  }

  return openDocument(session, payload, { scrollTop: 0, ...options, startedAt });
}

export function isReplacing(session: DocumentSession): boolean {
  return shown.session === session && session.meta !== null && !session.closed;
}

/** 表示中の文書を、表示する位置と履歴を変えずに読み直すための指定。 */
export function rereadOptions(session: DocumentSession): LoadOptions {
  return { remember: false, scrollTop: scrollTopOf(session), history: false };
}

/** 別のタブへの切り替えを待っている間は、その読み込みを妨げないよう読み直さない。 */
export function canReread(session: DocumentSession): boolean {
  return !session.closed && !navigation.isLeaving(session);
}

/**
 * 別の文書へ移る直前に、画面とエディターが持つ値を、表示中の文書へ控える。
 * 読み込みを待つ間の編集も含めるため、切り替えを始めた時点ではなく、読み込みが終わった時点で呼ぶ。
 */
function stashShown(next: DocumentSession): void {
  const { session } = shown;
  if (session === next || session.closed || session.meta === null) return;

  session.scrollTop = scrollTopOf(session);
  const text = getDocumentText();
  session.text = session.isDirty || session.meta.path === null ? text : null;
  session.seen.record({ text, byOthers: false });
  session.seen.dropBlocks();
}

/** 本文を差し替える前に呼ぶ。別のファイルを開く場合は、前の内容と比べない。 */
function recordReplacement(session: DocumentSession, payload: StoredPayload, options: LoadOptions): void {
  const { seen, meta } = session;
  const { path, content } = payload;
  if (meta?.path !== path && content !== seen.latest) {
    seen.reset();
    session.changes = null;
  } else if (shown.session === session && !session.closed) {
    seen.record({ text: getDocumentText(), byOthers: false });
  }
  // 文字コードを選び直したときの違いは、ファイルの変更ではない。
  seen.record({ text: content, byOthers: options.encoding === undefined });
}

export function externalOpenActions(path: string): NoticeAction[] {
  return [
    {
      label: t.link.open,
      run: () => {
        void getPlatform()
          .shell.openLocalFile(path)
          .catch(() => {
            noticeStore.current = { level: 'error', message: t.link.outOfScope(path) };
          });
      },
    },
    {
      label: t.link.reveal,
      run: () => {
        void getPlatform().shell.revealInFileManager(path);
      },
    },
  ];
}

async function watch(path: string): Promise<void> {
  try {
    await getPlatform().files.watchPath(path);
  } catch {
    // 監視できなくても、文書は開ける。
  }
}

/** Edit ではプレビューが非表示で位置を持たず、切り替えの途中では前の文書を描画しているため、控えた値を返す。 */
export function scrollTopOf(session: DocumentSession): number {
  if (shown.session !== session || viewStore.mode === 'edit') return session.scrollTop;
  return previewSurface.scrollTopOf(session) ?? session.scrollTop;
}

function traceMark(options: LoadOptions, id: string, note?: string): void {
  if (options.trace !== true) return;
  if (note === undefined) mark(id);
  else mark(id, note);
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
