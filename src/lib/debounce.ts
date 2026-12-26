export interface Debounced<Args extends unknown[]> {
  (...args: Args): void;
  cancel: () => void;
}

/** 続けて操作できる値を保存するまでの待ち時間。 */
export const PERSIST_DELAY_MS = 400;

/** 最後の呼び出しから `delayMs` が過ぎたときに 1 回だけ、最後の引数で実行する。 */
export function debounce<Args extends unknown[]>(run: (...args: Args) => void, delayMs: number): Debounced<Args> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const schedule = (...args: Args): void => {
    cancel();
    timer = setTimeout(() => {
      timer = null;
      run(...args);
    }, delayMs);
  };
  return Object.assign(schedule, { cancel });
}
