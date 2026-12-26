/** 遅延チャンクが持つキャッシュや監視を、静的に参照せずに解放するための登録先。 */
const releases = new Set<() => void>();

/** 同じ関数を繰り返し渡しても、登録は 1 件になる。 */
export function releaseOnClose(release: () => void): void {
  releases.add(release);
}

export function releaseLazyResources(): void {
  for (const release of releases) release();
  releases.clear();
}
