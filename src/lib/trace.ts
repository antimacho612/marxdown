/** Rust の T0 は UNIX epoch で届くため、`timeOrigin + now - t0EpochMs` で基準を合わせる。 */
import type { TraceConfig, TraceMark } from '@/platform';

let config: TraceConfig | null = null;
const marks: TraceMark[] = [];

export function initTrace(next: TraceConfig | null): void {
  config = next;
}

export function isTracing(): boolean {
  return config?.enabled === true;
}

function toT0(now: number): number {
  if (!config) return now;
  return performance.timeOrigin + now - config.t0EpochMs;
}

export function mark(id: string, note?: string): void {
  if (!config?.enabled) return;
  try {
    performance.mark(`marxdown:${id}`);
  } catch {
    // 計測の失敗でアプリの動作を止めない。
  }
  marks.push(note === undefined ? { id, atMs: toT0(performance.now()) } : { id, atMs: toT0(performance.now()), note });
}

/** NOTE: T4 はモジュールが評価される前の時刻のため、Rust 側の注入スクリプトが記録する。 */
export function adoptT4(): void {
  if (!config?.enabled) return;
  const raw = (globalThis as { __MARXDOWN_T4__?: number }).__MARXDOWN_T4__;
  if (typeof raw === 'number') marks.push({ id: 'T4', atMs: toT0(raw) });
}

export function drain(): TraceMark[] {
  const out = marks.slice();
  marks.length = 0;
  return out;
}
