import { enhance, paintMarp, patch } from '@/features/preview';
import { takeEditorLead, viewStore } from '@/features/view';
import { t } from '@/i18n';
import { toMessage } from '@/lib/error';
import { dirOf } from '@/lib/path';
import { isOutlineOnScreen, refreshOutline, refreshSearch } from '@/lib/refresh';
import type { OutlineItem } from '@/markdown/plugins/line-map';

import { getParseOptions, getParser } from './open';
import { documentStore } from './store.svelte';
import { getDocumentText } from './text';

const PREVIEW_SELECTOR = '#mx-preview';

/** 日本語入力で確定までに何度も発火する変更イベントを吸収できる長さにする。 */
const DEBOUNCE_MS = 120;

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;
let again = false;

let outlineStale = false;

export interface LiveRenderTiming {
  scheduledAt: number;
  startedAt: number;
  parseWaitMs: number;
  parseMs: number;
  paintedAt: number;
}

let observer: ((timing: LiveRenderTiming) => void) | null = null;
let scheduledAt = 0;

const debug = { scheduled: 0, started: 0, finished: 0, lastError: null as string | null };

export function liveRenderDebug(): typeof debug {
  return { ...debug };
}

export function observeLiveRender(next: ((timing: LiveRenderTiming) => void) | null): void {
  observer = next;
}

export function scheduleLiveRender(): void {
  outlineStale = true;
  if (!wantsRender()) return;

  debug.scheduled++;
  if (observer) scheduledAt = performance.now();

  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void renderNow();
  }, DEBOUNCE_MS);
}

function wantsRender(): boolean {
  const mode = viewStore.mode;
  if (mode === 'split') return true;
  return mode === 'edit' && isOutlineOnScreen();
}

export async function refreshOutlineOnOpen(): Promise<void> {
  if (viewStore.mode !== 'edit') return;
  await renderNow();
}

export function cancelLiveRender(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
}

export async function latestOutline(): Promise<readonly OutlineItem[]> {
  if (viewStore.mode === 'preview') return documentStore.outline;
  cancelLiveRender();
  if (inflight) await inflight;
  if (outlineStale) await renderNow();
  return documentStore.outline;
}

/** NOTE: 並行して実行すると、古い結果が後から届いて本文が前の状態に戻る。 */
export function renderNow(): Promise<void> {
  if (inflight) {
    again = true;
    return inflight;
  }
  inflight = renderUntilSettled();
  return inflight;
}

async function renderUntilSettled(): Promise<void> {
  try {
    await renderOnce();
  } finally {
    inflight = null;
  }
  if (again) {
    again = false;
    await renderNow();
  }
}

async function renderOnce(): Promise<void> {
  const parser = getParser();
  const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
  const meta = documentStore.meta;
  if (!parser || !container || !meta) return;

  debug.started++;
  // NOTE: 次の打鍵で上書きされるため、予約した時刻を先に控える。
  const scheduledFor = scheduledAt;
  const startedAt = observer ? performance.now() : 0;
  // NOTE: パース中の打鍵を検出できるよう、本文を読む前に false にする。
  outlineStale = false;
  try {
    const parsed = await parser.parse(getDocumentText(), getParseOptions());
    const parsedAt = observer ? performance.now() : 0;

    const visible = viewStore.mode !== 'edit';

    if (visible) {
      // 再描画によるスクロールで、エディターが打っている行から離れないようにする。
      takeEditorLead();
      if (parsed.marp) {
        // NOTE: スライドは差分更新せず、全体を入れ直す。
        const scrollTop = container.scrollTop;
        const { notice } = await paintMarp(container, parsed.marp, dirOf(meta.path ?? ''));
        if (container.scrollTop !== scrollTop) container.scrollTop = scrollTop;
        if (notice) documentStore.notice = { level: 'warning', message: notice };
      } else {
        patch(container, parsed.blocks, parsed.frontMatterHtml);
      }
    }

    documentStore.frontMatter = parsed.frontMatter;
    documentStore.textStats = parsed.textStats;
    documentStore.outline = parsed.outline;

    if (visible) {
      enhance(container, { baseDir: dirOf(meta.path ?? '') });
      refreshSearch();
      refreshOutline();
    }

    observer?.({
      scheduledAt: scheduledFor,
      startedAt,
      parseWaitMs: parsedAt - startedAt,
      parseMs: parsed.parseMs,
      paintedAt: performance.now(),
    });
    debug.finished++;
  } catch (e) {
    // NOTE: `void renderNow()` で呼ばれるため、例外を投げても捕捉されない。
    debug.lastError = toMessage(e);
    outlineStale = true;
    documentStore.notice = { level: 'error', message: t.error.renderFailed };
  }
}

export function resetLiveRender(): void {
  cancelLiveRender();
  inflight = null;
  again = false;
  outlineStale = false;
  observer = null;
}
