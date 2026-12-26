import { zoomIn, zoomOut } from './zoom';

/** NOTE: 高解像度ホイールは、1 ノッチを `deltaY` 100 より大きい値で送ることがある。 */
const STEP_THRESHOLD = 100;

const LINE_HEIGHT_PX = 16;
const PAGE_HEIGHT_PX = 400;

let accumulated = 0;

/**
 * NOTE: `passive: false` でないと WebView のページズームを止められない。
 * Monaco がバブリングの前に伝播を止めるため、捕捉フェーズで登録する。
 */
export function installWheelZoom(): () => void {
  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();

    const delta = normalize(event);
    if (delta === 0) return;

    const clamped = Math.sign(delta) * Math.min(Math.abs(delta), STEP_THRESHOLD);

    if (Math.sign(clamped) !== Math.sign(accumulated)) accumulated = 0;
    accumulated += clamped;

    while (accumulated <= -STEP_THRESHOLD) {
      accumulated += STEP_THRESHOLD;
      zoomIn();
    }
    while (accumulated >= STEP_THRESHOLD) {
      accumulated -= STEP_THRESHOLD;
      zoomOut();
    }
  };

  globalThis.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return () => {
    globalThis.removeEventListener('wheel', onWheel, { capture: true });
    accumulated = 0;
  };
}

function normalize(event: WheelEvent): number {
  switch (event.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE: {
      return event.deltaY * LINE_HEIGHT_PX;
    }
    case WheelEvent.DOM_DELTA_PAGE: {
      return event.deltaY * PAGE_HEIGHT_PX;
    }
    default: {
      return event.deltaY;
    }
  }
}
