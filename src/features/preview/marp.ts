/** `main` から遅延チャンクを静的に参照しないよう、関数だけを保持する。 */
let disposeView: (() => void) | null = null;

export async function loadMarp() {
  const { mountMarp, disposeMarp, ready } = await import('./lazy/marp');
  await ready;
  disposeView = disposeMarp;
  return mountMarp;
}

export function releaseMarp(): void {
  disposeView?.();
}
