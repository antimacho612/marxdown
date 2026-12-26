/** `document` がこの feature を参照するため、循環を避けて開き直しの処理を注入で受け取る。 */
import { revertHistoryStep, stepHistory } from './history';

export interface HistoryNavigator {
  scrollTop: () => number;
  reopen: (path: string, scrollTop: number) => Promise<boolean>;
}

let navigator: HistoryNavigator | null = null;

export function configureHistory(next: HistoryNavigator): void {
  navigator = next;
}

export function goBack(key: number | null): Promise<void> {
  return step(key, -1);
}

export function goForward(key: number | null): Promise<void> {
  return step(key, 1);
}

async function step(key: number | null, delta: -1 | 1): Promise<void> {
  if (!navigator) throw new Error('configureHistory が呼ばれていない');

  const target = stepHistory(key, delta, navigator.scrollTop());
  if (!target) return;

  const opened = await navigator.reopen(target.path, target.scrollTop);

  if (!opened) revertHistoryStep(key, delta);
}
