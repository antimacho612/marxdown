/** 動的 import で呼ぶと、使っていない機能のチャンクまで取得するため、受け取る側から登録する。 */

let searchRefresher: (() => void) | null = null;

export function registerSearchRefresher(refresh: (() => void) | null): void {
  searchRefresher = refresh;
}

export function refreshSearch(): void {
  searchRefresher?.();
}

let outlineRefresher: (() => void) | null = null;

export function registerOutlineRefresher(refresh: (() => void) | null): void {
  outlineRefresher = refresh;
}

export function refreshOutline(): void {
  outlineRefresher?.();
}

let outlineOnScreen = false;

export function setOutlineOnScreen(on: boolean): void {
  outlineOnScreen = on;
}

export function isOutlineOnScreen(): boolean {
  return outlineOnScreen;
}
