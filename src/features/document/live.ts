import { previewSurface } from '@/features/preview';
import { takeEditorLead, viewStore } from '@/features/view';
import { t } from '@/i18n';
import { toMessage } from '@/lib/error';
import { noticeStore } from '@/lib/notices.svelte';
import { dirOf } from '@/lib/path';
import type { OutlineItem } from '@/markdown/plugins/line-map';
import type { ParseResult } from '@/markdown/protocol';

import { whileShown } from './navigation';
import { getParseOptions, getParser } from './parser';
import { documentStore } from './store.svelte';
import { getDocumentText } from './text';

/** 日本語入力で確定までに何度も発火する変更イベントを吸収できる長さにする。 */
const DEBOUNCE_MS = 120;

export interface LiveRenderTiming {
  scheduledAt: number;
  startedAt: number;
  parseWaitMs: number;
  parseMs: number;
  paintedAt: number;
}

export class LiveRenderer {
  /** 計測のときだけ設定する。 */
  observer: ((timing: LiveRenderTiming) => void) | null = null;
  outlineOnScreen = false;
  readonly counts = { scheduled: 0, started: 0, finished: 0, lastError: null as string | null };

  #timer: ReturnType<typeof setTimeout> | null = null;
  #inflight: Promise<void> | null = null;
  #again = false;
  #outlineStale = false;
  #edits = 0;
  #scheduledAt = 0;

  schedule(): void {
    this.#edits++;
    this.#outlineStale = true;
    if (!this.#wantsRender()) return;

    this.counts.scheduled++;
    if (this.observer) this.#scheduledAt = performance.now();

    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.renderNow();
    }, DEBOUNCE_MS);
  }

  cancel(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
  }

  /** 返す関数は、呼んだ後に本文が編集されていなければ `true` を返す。 */
  whileUnedited(): () => boolean {
    const before = this.#edits;
    return () => before === this.#edits;
  }

  async refreshOutlineOnOpen(): Promise<void> {
    if (viewStore.mode !== 'edit') return;
    await this.renderNow();
  }

  async latestOutline(): Promise<readonly OutlineItem[]> {
    if (viewStore.mode === 'preview') return documentStore.outline;
    this.cancel();
    if (this.#inflight) await this.#inflight;
    if (this.#outlineStale) await this.renderNow();
    return documentStore.outline;
  }

  /** NOTE: 並行して実行すると、古い結果が後から届いて本文が前の状態に戻る。 */
  renderNow(): Promise<void> {
    if (this.#inflight) {
      this.#again = true;
      return this.#inflight;
    }
    this.#inflight = this.#renderUntilSettled();
    return this.#inflight;
  }

  #wantsRender(): boolean {
    const { mode } = viewStore;
    if (mode === 'split') return true;
    return mode === 'edit' && this.outlineOnScreen;
  }

  async #renderUntilSettled(): Promise<void> {
    try {
      await this.#renderOnce();
    } finally {
      this.#inflight = null;
    }
    if (this.#again) {
      this.#again = false;
      await this.renderNow();
    }
  }

  async #renderOnce(): Promise<void> {
    const { session } = documentStore;
    if (!session.meta) return;

    const isShown = whileShown();
    this.counts.started++;
    // NOTE: 次の打鍵で上書きされるため、予約した時刻を先に控える。
    const scheduledFor = this.#scheduledAt;
    const startedAt = this.observer ? performance.now() : 0;
    // NOTE: パース中の打鍵を検出できるよう、本文を読む前に false にする。
    this.#outlineStale = false;
    try {
      const parsed = await getParser().parse(getDocumentText(), getParseOptions());
      if (!isShown()) return;
      const parsedAt = this.observer ? performance.now() : 0;

      if (viewStore.mode !== 'edit') {
        // 再描画によるスクロールで、エディターが打っている行から離れないようにする。
        takeEditorLead();
        const baseDir = dirOf(session.meta.path ?? '');
        const rendered = await previewSurface.render(parsed, { mode: 'patch', owner: session, baseDir });
        if (!rendered || !isShown()) return;
        if (rendered.notice !== null) noticeStore.current = { level: 'warning', message: rendered.notice };
      }

      publishText(parsed);
      documentStore.outline = parsed.outline;

      this.observer?.({
        scheduledAt: scheduledFor,
        startedAt,
        parseWaitMs: parsedAt - startedAt,
        parseMs: parsed.parseMs,
        paintedAt: performance.now(),
      });
      this.counts.finished++;
    } catch (e) {
      if (!isShown()) return;
      // NOTE: `void renderNow()` で呼ばれるため、例外を投げても捕捉されない。
      this.counts.lastError = toMessage(e);
      this.#outlineStale = true;
      noticeStore.current = { level: 'error', message: t.error.renderFailed };
    }
  }
}

export const liveRender = new LiveRenderer();

export function publishText({ frontMatter, textStats }: ParseResult): void {
  documentStore.frontMatter = frontMatter;
  documentStore.textStats = textStats;
}
