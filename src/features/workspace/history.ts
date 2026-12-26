export interface HistoryEntry {
  path: string;
  scrollTop: number;
}

const LIMIT = 50;

/** 1 つのタブで開いた文書の履歴（F-NAV-07）。 */
export class VisitHistory {
  #entries: HistoryEntry[] = [];
  #cursor = -1;

  get canGoBack(): boolean {
    return this.#cursor > 0;
  }

  get canGoForward(): boolean {
    return this.#cursor >= 0 && this.#cursor < this.#entries.length - 1;
  }

  push(path: string, currentScrollTop: number): void {
    const current = this.#entries[this.#cursor];
    // 同じファイルを開き直しただけなら積まない。
    if (current?.path === path) return;
    if (current) current.scrollTop = currentScrollTop;

    this.#entries = [...this.#entries.slice(0, this.#cursor + 1), { path, scrollTop: 0 }].slice(-LIMIT);
    this.#cursor = this.#entries.length - 1;
  }

  step(delta: -1 | 1, currentScrollTop: number): HistoryEntry | null {
    const next = this.#entries[this.#cursor + delta];
    if (next === undefined) return null;

    const current = this.#entries[this.#cursor];
    if (current) current.scrollTop = currentScrollTop;
    this.#cursor += delta;
    return next;
  }

  /** NOTE: 開けないのに現在位置だけ移動すると、操作回数と移動段数が一致しなくなる。 */
  revert(delta: -1 | 1): void {
    this.#cursor -= delta;
  }

  relocate(relocate: (path: string) => string | null): void {
    for (const entry of this.#entries) entry.path = relocate(entry.path) ?? entry.path;
  }
}
