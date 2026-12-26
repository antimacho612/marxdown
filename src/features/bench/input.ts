/** NOTE: 遅延を計測から漏らさないよう、実行時刻ではなく予定時刻を起点にする。 */
/* NOTE: 並行に実行すると予定の時刻に入力できず、計測が成立しない。 */
/* eslint-disable no-await-in-loop */
import {
  documentStore,
  getParser,
  liveRenderDebug,
  observeLiveRender,
  type LiveRenderTiming,
} from '@/features/document';
import { setMode } from '@/features/mode';
import { viewStore } from '@/features/view';
import { previewElement } from '@/lib/preview-element';
import { getPlatform } from '@/platform';

const PLAN = {
  bursts: 24,
  keysPerBurst: 8,
  minGapMs: 40,
  maxGapMs: 90,
  /** debounce（120ms）を必ず超える値にする。 */
  pauseMs: 260,
  seed: 0x4d_58_44_4e,
} as const;

const ALPHABET = 'marxdown ';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d_2b_79_f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * `waitMs` はメインスレッドの空き待ち、`typeMs` は Monaco の編集、`responseMs` は打鍵から次のフレーム、`latencyMs` は予定時刻から次のフレームまでの時間を表す。
 * NOTE: Windows のタイマーの粗さ（約 5ms）が `waitMs` に、vsync 待ち（0〜16ms）が `responseMs` と `latencyMs` に含まれる。
 */
interface KeySample {
  waitMs: number;
  typeMs: number;
  responseMs: number;
  latencyMs: number;
}

interface PreviewSample {
  totalMs: number;
  debounceMs: number;
  parseWaitMs: number;
  parseMs: number;
  paintMs: number;
}

interface Stats {
  n: number;
  p50: number;
  p95: number;
  max: number;
  mean: number;
}

function stats(values: number[]): Stats {
  if (values.length === 0) return { n: 0, p50: Number.NaN, p95: Number.NaN, max: Number.NaN, mean: Number.NaN };
  const sorted = values.toSorted((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? Number.NaN;
  return {
    n: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    max: sorted.at(-1) ?? Number.NaN,
    mean: sorted.reduce((a, b) => a + b, 0) / sorted.length,
  };
}

function sleepUntil(target: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, target - performance.now()));
  });
}

/** NOTE: rAF のコールバックは登録順に呼ばれるため、Monaco の描画の後に実行される。 */
function nextFrame(): Promise<number> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve(performance.now()));
  });
}

async function settle(count: () => number, quietMs: number, timeoutMs: number): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  let last = count();
  let lastChangedAt = performance.now();

  while (performance.now() < deadline) {
    await sleepUntil(performance.now() + 100);
    const now = count();
    if (now !== last) {
      last = now;
      lastChangedAt = performance.now();
    } else if (performance.now() - lastChangedAt >= quietMs) {
      return;
    }
  }
}

async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (predicate()) return true;
    await sleepUntil(performance.now() + 25);
  }
  return predicate();
}

export async function runInputBench(): Promise<void> {
  const platform = getPlatform();
  const keys: KeySample[] = [];
  const previews: PreviewSample[] = [];
  let error: string | null = null;
  let renders = 0;
  let mode = 'unknown';

  try {
    if (viewStore.mode !== 'split') await setMode('split');

    const editor = await import('@/features/editor/lazy/editor');
    const mounted = await waitFor(() => editor.isEditorMounted(), 60_000);
    if (!mounted) throw new Error('エディターが載らなかった');

    editor.moveToEndForBench();
    editor.focusEditor();

    await sleepUntil(performance.now() + 1000);

    mode = viewStore.mode;

    const startedAt = performance.now();
    observeLiveRender((timing: LiveRenderTiming) => {
      renders++;
      if (timing.scheduledAt < startedAt) return;
      void nextFrame().then((frameAt) => {
        previews.push({
          totalMs: frameAt - timing.scheduledAt,
          debounceMs: timing.startedAt - timing.scheduledAt,
          parseWaitMs: timing.parseWaitMs,
          parseMs: timing.parseMs,
          paintMs: timing.paintedAt - timing.startedAt - timing.parseWaitMs,
        });
        return frameAt;
      });
    });

    const random = seeded(PLAN.seed);
    let cursor = performance.now();

    for (let burst = 0; burst < PLAN.bursts; burst++) {
      for (let i = 0; i < PLAN.keysPerBurst; i++) {
        cursor += PLAN.minGapMs + random() * (PLAN.maxGapMs - PLAN.minGapMs);
        const target = cursor;

        await sleepUntil(target);
        const firedAt = performance.now();
        editor.typeForBench(ALPHABET[(burst * PLAN.keysPerBurst + i) % ALPHABET.length] ?? 'x');
        const typedAt = performance.now();
        const renderedAt = await nextFrame();

        keys.push({
          waitMs: firedAt - target,
          typeMs: typedAt - firedAt,
          responseMs: renderedAt - firedAt,
          latencyMs: renderedAt - target,
        });
      }
      cursor += PLAN.pauseMs;
      await sleepUntil(cursor);
    }

    await settle(() => previews.length, 1500, 15_000);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    observeLiveRender(null);
  }

  const report = {
    version: 1,
    plan: PLAN,
    error,
    diagnostics: {
      renders,
      mode,
      live: liveRenderDebug(),
      hasParser: getParser() !== null,
      hasMeta: documentStore.meta !== null,
      hasContainer: previewElement() !== null,
    },
    keyResponseMs: stats(keys.map((s) => s.responseMs)),
    keyLatencyMs: stats(keys.map((s) => s.latencyMs)),
    keyWaitMs: stats(keys.map((s) => s.waitMs)),
    keyTypeMs: stats(keys.map((s) => s.typeMs)),
    previewTotalMs: stats(previews.map((s) => s.totalMs)),
    previewDebounceMs: stats(previews.map((s) => s.debounceMs)),
    previewParseWaitMs: stats(previews.map((s) => s.parseWaitMs)),
    previewParseMs: stats(previews.map((s) => s.parseMs)),
    previewPaintMs: stats(previews.map((s) => s.paintMs)),
    samples: { keys, previews },
  };

  await platform.lifecycle.benchInputDone(JSON.stringify(report));
}
