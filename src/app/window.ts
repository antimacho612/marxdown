/** NOTE: 最大化の状態は押した側で反転させず、OS 側の変化を Rust 経由で受け取って反映する。 */
import { viewStore } from '@/features/view';
import { getPlatform } from '@/platform';

export function minimizeWindow(): void {
  void getPlatform().windows.minimizeWindow();
}

export function toggleMaximizeWindow(): void {
  void getPlatform().windows.toggleMaximizeWindow();
}

export function closeWindow(): void {
  void getPlatform().windows.closeWindow();
}

export function installWindowState(): () => void {
  const { windows } = getPlatform();
  const stopMaximized = windows.onWindowMaximizedChanged((maximized) => {
    viewStore.maximized = maximized;
  });
  const stopHover = windows.onMaximizeHoverChanged((hovered) => {
    viewStore.maximizeHovered = hovered;
  });
  void windows.isWindowMaximized().then((maximized) => {
    viewStore.maximized = maximized;
    return maximized;
  });

  return () => {
    stopMaximized();
    stopHover();
  };
}

const SNAP_REPORT_DEBOUNCE_MS = 120;

let target: HTMLElement | null = null;

/**
 * NOTE: `ResizeObserver` は位置の変化を検知できないため、`resize` を監視する。
 * マウント直後の測定は強制同期レイアウト（32〜35ms）を発生させるため、ここでは測らない。
 */
export function trackSnapLayoutsTarget(element: HTMLElement): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      report(element);
    }, SNAP_REPORT_DEBOUNCE_MS);
  };

  target = element;
  globalThis.addEventListener('resize', schedule);

  return () => {
    if (target === element) target = null;
    if (timer !== null) clearTimeout(timer);
    globalThis.removeEventListener('resize', schedule);
  };
}

export function reportSnapLayoutsTarget(): void {
  if (!target) return;
  report(target);
}

function report(element: HTMLElement): void {
  const box = element.getBoundingClientRect();
  void getPlatform().windows.setSnapLayoutsTarget({
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
  });
}
