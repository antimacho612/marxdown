/** 履歴やスクロール位置の扱いが入口ごとに分かれないよう、文書を開く処理はすべてここを通す。 */
import { enhance, paint, paintMarp, scrollToAnchor } from '@/features/preview';
import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { dirOf } from '@/lib/path';
import { refreshOutline, refreshSearch } from '@/lib/refresh';
import { mark } from '@/lib/trace';
import type { MarkdownParser, ParseOptions } from '@/markdown/parser';
import type { FrontMatterStyle } from '@/markdown/protocol';
import { getPlatform, type DocumentPayload, type Encoding } from '@/platform';

import { restoreUnsaved, type UnsavedState } from './dirty';
import { confirmDiscard } from './discard';
import { loadMarpThemes } from './marp-themes';
import { beginOpen, cancelPendingOpen, commitOpen, isLeaving } from './navigation';
import type { DocumentSession, StoredMeta } from './session.svelte';
import { documentStore, notifyStatus, toMeta, type NoticeAction, type StoredPayload } from './store.svelte';
import { captureText, getDocumentText, isTextUnchanged, showDocument } from './text';

const PREVIEW_SELECTOR = '#mx-preview';

export interface OpenerConfig {
  parser: MarkdownParser;
  onOpened: (meta: StoredMeta, options: { remember: boolean }) => void;
  onMissing: (path: string) => void;
  /** `document` は `settings` を参照できないため、設定はパースのたびに読む関数で受け取る。 */
  softBreak: () => boolean;
  syntax: () => readonly string[];
  frontMatter?: () => FrontMatterStyle;
  marpThemes?: () => readonly string[];
}

let config: OpenerConfig | null = null;

export function configureOpener(next: OpenerConfig): void {
  config = next;
}

export function getParser(): MarkdownParser | null {
  return config?.parser ?? null;
}

export function getParseOptions(): ParseOptions {
  return {
    breaks: config?.softBreak() ?? false,
    syntax: config?.syntax() ?? [],
    frontMatter: config?.frontMatter?.() ?? 'table',
    marpThemes: () => loadMarpThemes(config?.marpThemes?.() ?? []),
  };
}

export interface OpenOptions {
  startedAt?: number;
  /** 省略すると、スクロール位置を変えない。 */
  scrollTop?: number;
  remember?: boolean;
  confirm?: boolean;
  anchor?: string;
  history?: boolean;
  /** 開いた直後に戻す未保存の状態。省略すると、ディスクと一致した状態から始める。 */
  unsaved?: UnsavedState;
  /** 読み込みを待つ間に、置き換える文書が編集されたときに呼ぶ。省略すると、破棄してよいかを尋ねる。 */
  onEdited?: () => void;
  trace?: boolean;
  encoding?: Encoding;
  betweenParseAndPaint?: () => void;
}

export interface ReloadOptions {
  encoding?: Encoding;
  status?: string;
  confirm?: boolean;
  onEdited?: () => void;
}

export interface OpenOutcome {
  parseMs: number;
  paintMs: number;
  chunks: number;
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
  options: OpenOptions = {},
): Promise<OpenResult> {
  const opener = config;
  if (!opener) throw new Error('configureOpener が呼ばれていない');

  const startedAt = options.startedAt ?? performance.now();
  // シェルの描画と重ねるため、パースを先に開始してから待つ。
  traceMark(options, 'T6', `${payload.content.length} chars`);
  const parsing = opener.parser.parse(payload.content, {
    breaks: opener.softBreak(),
    syntax: opener.syntax(),
    frontMatter: opener.frontMatter?.() ?? 'table',
    marpThemes: () => loadMarpThemes(opener.marpThemes?.() ?? [], true),
  });

  const isShown = commitOpen();
  stashShown(session);

  if (options.history !== false && payload.path !== null) session.history.push(payload.path, scrollTopOf(session));
  if (options.scrollTop !== undefined) session.scrollTop = options.scrollTop;

  const meta = toMeta(payload);
  session.meta = meta;

  // NOTE: エディターがマウントされていると Monaco への書き込みを伴うため、パースの開始後に置く。
  showDocument(session, payload.content);

  // 開き直しでもここを通るので、再読み込み後にダーティが残らない（F-EDIT-03）。
  restoreUnsaved(options.unsaved ?? { textDirty: false, eolOverride: null });

  options.betweenParseAndPaint?.();

  try {
    const parsed = await parsing;
    if (!isShown()) return 'superseded';
    traceMark(options, 'T7', `${parsed.chunks.length} chunks, parse=${parsed.parseMs.toFixed(1)}ms`);

    const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
    if (!container) throw new Error(`${PREVIEW_SELECTOR} が見つからない`);

    const marp = parsed.marp ? await paintMarp(container, parsed.marp, dirOf(payload.path ?? '')) : null;
    const result = marp ?? paint(container, parsed.chunks, parsed.frontMatterHtml, parsed.blocks);
    if (options.scrollTop !== undefined) container.scrollTop = options.scrollTop;

    documentStore.frontMatter = parsed.frontMatter;
    documentStore.textStats = parsed.textStats;
    documentStore.notice = marp?.notice ? { level: 'warning', message: marp.notice } : null;

    await nextFrame();
    if (!isShown()) return 'superseded';
    traceMark(options, 'T8');

    // NOTE: 手前に置くと、アウトラインの描画が T8 までの時間に加算される。
    documentStore.outline = parsed.outline;

    const outcome: OpenOutcome = {
      parseMs: parsed.parseMs,
      paintMs: result.firstChunkAt - startedAt,
      chunks: parsed.chunks.length,
    };
    documentStore.stats = outcome;

    // NOTE: 段階的描画では残りのチャンクがまだ無いため、全部入った後にもう一度呼ぶ。
    const enhanceOptions = { baseDir: dirOf(payload.path ?? '') };
    enhance(container, enhanceOptions);

    refreshSearch();

    // 段階的描画では移動先がまだ無いことがあるため、全部入った後に再試行する。
    let anchorPending = options.anchor !== undefined && !scrollToAnchor(container, options.anchor);

    void result.done.then((at) => {
      enhance(container, enhanceOptions);
      refreshOutline();
      if (anchorPending && options.anchor !== undefined) {
        anchorPending = !scrollToAnchor(container, options.anchor);
      }
      // 段階的描画の途中では `scrollHeight` が足りず復元位置が切り詰められるため、全部入った後に設定し直す。
      const { scrollTop = 0 } = options;
      if (scrollTop > 0 && container.scrollTop < scrollTop) container.scrollTop = scrollTop;
      if (options.trace === true) mark('T8-all', `${(at - startedAt).toFixed(1)}ms`);
      return at;
    });

    opener.onOpened(meta, { remember: options.remember !== false });

    if (payload.path !== null) void watch(payload.path);

    return outcome;
  } catch {
    if (!isShown()) return 'superseded';
    documentStore.notice = { level: 'error', message: t.error.renderFailed };
    return null;
  }
}

/** 表示中の文書を置き換える場合は、未保存の内容を破棄してよいかを先に尋ねる。 */
export async function openPath(session: DocumentSession, path: string, options: OpenOptions = {}): Promise<OpenResult> {
  if (options.confirm !== false && isReplacing(session) && !(await confirmDiscard())) return null;
  return readAndOpen(session, path, options);
}

async function readAndOpen(session: DocumentSession, path: string, options: OpenOptions): Promise<OpenResult> {
  const startedAt = options.startedAt ?? performance.now();
  const isLatest = beginOpen(session);
  const before = captureText();
  const eolBefore = documentStore.eolOverride;

  let payload: DocumentPayload;
  try {
    payload = await getPlatform().readDocument(path, options.encoding);
  } catch (e) {
    if (!isLatest()) return 'superseded';
    cancelPendingOpen();
    const kind = kindOf(e);
    const missing = kind === 'not-found' && config !== null;
    documentStore.notice = {
      level: 'error',
      message: describeOpenError(e, path) + (missing ? t.error.removedFromRecent : ''),
      ...(kind === 'binary' && { actions: externalOpenActions(path) }),
    };
    if (missing) config?.onMissing(path);
    return null;
  }

  if (!isLatest()) return 'superseded';

  // 読み込みを待つ間の編集は、尋ねずに破棄しない（F-EDIT-03）。
  // 別のタブへ開く場合は、表示中の文書がタブとして残るため対象外である。
  const edited = documentStore.eolOverride !== eolBefore || !isTextUnchanged(before);
  if (edited && isReplacing(session)) {
    cancelPendingOpen();
    if (options.onEdited === undefined) return openPath(session, path, { ...options, confirm: true });
    options.onEdited();
    return null;
  }

  return openDocument(session, payload, { scrollTop: 0, ...options, startedAt });
}

function isReplacing(session: DocumentSession): boolean {
  return documentStore.session === session && session.meta !== null && !session.closed;
}

/**
 * 表示中の文書を、表示する位置を保ったまま読み直す。
 * 別のタブへの切り替えを待っている間は、その読み込みを妨げないよう何もしない。
 */
export async function rereadPath(
  session: DocumentSession,
  path: string,
  options: Pick<OpenOptions, 'encoding' | 'confirm' | 'onEdited' | 'remember'> = {},
): Promise<OpenResult> {
  if (session.closed || isLeaving(session)) return 'superseded';
  return openPath(session, path, { remember: false, ...options, scrollTop: scrollTopOf(session), history: false });
}

/**
 * 別の文書へ移る直前に、画面とエディターが持つ値を、表示中の文書へ控える。
 * 読み込みを待つ間の編集も含めるため、切り替えを始めた時点ではなく、読み込みが終わった時点で呼ぶ。
 */
function stashShown(next: DocumentSession): void {
  const shown = documentStore.session;
  if (shown === next || shown.closed || shown.meta === null) return;

  shown.scrollTop = scrollTopOf(shown);
  shown.text = shown.isDirty || shown.meta.path === null ? getDocumentText() : null;
}

export function externalOpenActions(path: string): NoticeAction[] {
  return [
    {
      label: t.link.open,
      run: () => {
        void getPlatform()
          .openLocalFile(path)
          .catch(() => {
            documentStore.notice = { level: 'error', message: t.link.outOfScope(path) };
          });
      },
    },
    {
      label: t.link.reveal,
      run: () => {
        void getPlatform().revealInFileManager(path);
      },
    },
  ];
}

export async function reloadCurrent(options: ReloadOptions = {}): Promise<OpenResult> {
  const { session } = documentStore;
  const path = session.meta?.path ?? null;
  if (path === null) return null;

  const outcome = await rereadPath(session, path, {
    ...(options.encoding && { encoding: options.encoding }),
    ...(options.confirm === false && { confirm: false }),
    ...(options.onEdited && { onEdited: options.onEdited }),
  });

  if (isOpened(outcome)) notifyStatus(options.status ?? t.open.reloaded);
  return outcome;
}

async function watch(path: string): Promise<void> {
  try {
    await getPlatform().watchPath(path);
  } catch {
    // 監視できなくても、文書は開ける。
  }
}

/** Edit ではプレビューが非表示で位置を持たないため、控えた値を返す。 */
export function scrollTopOf(session: DocumentSession): number {
  if (documentStore.session !== session || viewStore.mode === 'edit') return session.scrollTop;
  return document.querySelector<HTMLElement>(PREVIEW_SELECTOR)?.scrollTop ?? session.scrollTop;
}

function traceMark(options: OpenOptions, id: string, note?: string): void {
  if (options.trace !== true) return;
  if (note === undefined) mark(id);
  else mark(id, note);
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function kindOf(e: unknown): string | null {
  if (typeof e === 'object' && e !== null && 'kind' in e) {
    return String((e as { kind: unknown }).kind);
  }
  return null;
}

export function describeOpenError(e: unknown, path: string): string {
  const kind = kindOf(e);
  if (kind !== null) {
    const entry = (t.error as Record<string, unknown>)[kind];
    if (typeof entry === 'function') return (entry as (p: string) => string)(path);
    if (typeof entry === 'string') return entry;
  }
  return t.error.unexpected;
}
