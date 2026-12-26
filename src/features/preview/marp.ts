import type { MarpRender } from '@/markdown/protocol';

import { paint, type PaintResult } from './paint';

export interface MarpPaintResult extends PaintResult {
  notice: string | null;
}

/** `main` から遅延チャンクを静的に参照しないよう、関数だけを保持する。 */
let disposeView: (() => void) | null = null;

export async function paintMarp(container: HTMLElement, marp: MarpRender, baseDir: string): Promise<MarpPaintResult> {
  const { mountMarp, disposeMarp, ready } = await import('./lazy/marp');
  await ready;
  disposeView = disposeMarp;

  // 空で描画すると、段階的描画の打ち切りと差分更新の基準の破棄も行われる。
  paint(container, []);
  const { notice } = mountMarp(container, marp, baseDir);
  const firstChunkAt = performance.now();
  return { firstChunkAt, done: Promise.resolve(firstChunkAt), notice };
}

export function releaseMarp(): void {
  disposeView?.();
}
