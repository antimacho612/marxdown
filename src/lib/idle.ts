export interface IdleDeadline {
  timeRemaining(): number;
  didTimeout: boolean;
}

type IdleCallback = (deadline: IdleDeadline) => void;

/** NOTE: Safari と古い WebView には `requestIdleCallback` が無い。 */
export const requestIdle: (cb: IdleCallback) => void =
  typeof globalThis.requestIdleCallback === 'function'
    ? (cb) => globalThis.requestIdleCallback(cb)
    : (cb) => {
        setTimeout(() => cb({ timeRemaining: () => 8, didTimeout: true }), 0);
      };

/** 1 回のアイドルで残しておく時間（ms）。 */
const SLICE_FLOOR = 4;

export function processInIdle<T>(items: readonly T[], step: (item: T) => void): Promise<void> {
  if (items.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    let index = 0;
    const run = (deadline: IdleDeadline) => {
      do {
        const item = items[index];
        if (item === undefined) break;
        step(item);
        index++;
      } while (index < items.length && (deadline.timeRemaining() > SLICE_FLOOR || deadline.didTimeout));

      if (index < items.length) requestIdle(run);
      else resolve();
    };
    requestIdle(run);
  });
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}
