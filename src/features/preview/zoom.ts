/** NOTE: WebView のズームはクロームごと拡大するため使わない。 */
import { viewStore } from '@/features/view';
import { debounce, PERSIST_DELAY_MS } from '@/lib/debounce';
import { getPlatform } from '@/platform';

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 3;
export const ZOOM_DEFAULT = 1;

export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

const schedulePersist = debounce((zoom: number) => {
  void getPlatform().settings.setZoom(zoom);
}, PERSIST_DELAY_MS);

export function applyZoom(zoom: number, persist = true): number {
  const next = clamp(zoom);
  document.documentElement.style.setProperty('--mx-zoom', String(next));
  viewStore.zoom = next;
  if (persist) schedulePersist(next);
  return next;
}

export function zoomIn(): number {
  return applyZoom(nextStep(viewStore.zoom, 1));
}

export function zoomOut(): number {
  return applyZoom(nextStep(viewStore.zoom, -1));
}

export function zoomReset(): number {
  return applyZoom(ZOOM_DEFAULT);
}

export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

function nextStep(current: number, direction: 1 | -1): number {
  if (direction === 1) {
    return ZOOM_STEPS.find((s) => s > current + 1e-6) ?? ZOOM_MAX;
  }
  return ZOOM_STEPS.findLast((s) => s < current - 1e-6) ?? ZOOM_MIN;
}

function clamp(zoom: number): number {
  if (!Number.isFinite(zoom)) return ZOOM_DEFAULT;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
}
