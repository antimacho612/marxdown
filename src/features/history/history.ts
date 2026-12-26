export interface HistoryEntry {
  path: string;
  scrollTop: number;
}

const LIMIT = 50;

interface TabHistory {
  entries: HistoryEntry[];
  cursor: number;
}

const byTab = new Map<number, TabHistory>();

function stateOf(key: number): TabHistory {
  const found = byTab.get(key);
  if (found) return found;
  const created: TabHistory = { entries: [], cursor: -1 };
  byTab.set(key, created);
  return created;
}

export function pushHistory(key: number, path: string, currentScrollTop: number): void {
  const state = stateOf(key);
  const current = state.entries[state.cursor];

  if (current && current.path === path) {
    // 同じファイルを開き直しただけの場合（ダイアログで同じファイルを選ぶなど）。
    // 呼び出し側がスクロール位置を先頭へ戻しているため、記録する位置も先頭にする。
    current.scrollTop = 0;
    return;
  }
  if (current) current.scrollTop = currentScrollTop;

  state.entries = state.entries.slice(0, state.cursor + 1);
  state.entries.push({ path, scrollTop: 0 });
  if (state.entries.length > LIMIT) state.entries = state.entries.slice(state.entries.length - LIMIT);
  state.cursor = state.entries.length - 1;
}

export function stepHistory(key: number | null, delta: -1 | 1, currentScrollTop: number): HistoryEntry | null {
  if (key === null) return null;
  const state = stateOf(key);
  const next = state.cursor + delta;
  if (next < 0 || next >= state.entries.length) return null;

  const current = state.entries[state.cursor];
  if (current) current.scrollTop = currentScrollTop;

  state.cursor = next;
  return state.entries[next] ?? null;
}

/** NOTE: 開けないのにカーソルだけ移動すると、操作回数と移動段数が一致しなくなる。 */
export function revertHistoryStep(key: number | null, delta: -1 | 1): void {
  if (key === null) return;
  stateOf(key).cursor -= delta;
}

export function canGoBack(key: number | null): boolean {
  if (key === null) return false;
  return stateOf(key).cursor > 0;
}

export function canGoForward(key: number | null): boolean {
  if (key === null) return false;
  const state = stateOf(key);
  return state.cursor >= 0 && state.cursor < state.entries.length - 1;
}

export function dropHistory(key: number): void {
  byTab.delete(key);
}

export function relocateHistory(relocate: (path: string) => string | null): void {
  for (const state of byTab.values()) {
    for (const entry of state.entries) entry.path = relocate(entry.path) ?? entry.path;
  }
}

export function resetHistory(): void {
  byTab.clear();
}

export function historySnapshot(key: number): { entries: HistoryEntry[]; cursor: number } {
  const state = stateOf(key);
  return { entries: state.entries.map((e) => ({ ...e })), cursor: state.cursor };
}
