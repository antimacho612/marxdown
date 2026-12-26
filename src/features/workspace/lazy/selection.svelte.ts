export type Editing = { kind: 'rename'; path: string } | { kind: 'create'; parent: string; dir: boolean };

class SelectionStore {
  selected = $state<string[]>([]);
  anchor = $state<string | null>(null);
  clipboard = $state<{ paths: string[]; mode: 'copy' | 'cut' } | null>(null);
  editing = $state<Editing | null>(null);
  dropTarget = $state<string | null>(null);
  /** 新しい項目の要素がまだ無いため、読み直しの後に `FileTree.svelte` が移す。 */
  refocus = $state<string | null>(null);
  menu = $state<{ path: string | null; x: number; y: number } | null>(null);
}

export const selection = new SelectionStore();

export function selectOnly(path: string): void {
  selection.selected = [path];
  selection.anchor = path;
}

export function toggleSelected(path: string): void {
  selection.selected = selection.selected.includes(path)
    ? selection.selected.filter((item) => item !== path)
    : [...selection.selected, path];
  selection.anchor = path;
}

export function selectRange(path: string, order: readonly string[]): void {
  const from = selection.anchor === null ? -1 : order.indexOf(selection.anchor);
  const to = order.indexOf(path);
  if (from < 0 || to < 0) {
    selectOnly(path);
    return;
  }
  const [start, end] = from < to ? [from, to] : [to, from];
  selection.selected = order.slice(start, end + 1);
}

export function targetsFor(path: string): string[] {
  if (selection.selected.includes(path)) return [...selection.selected];
  selectOnly(path);
  return [path];
}

export function isCut(path: string): boolean {
  return selection.clipboard?.mode === 'cut' && selection.clipboard.paths.includes(path);
}

export function forgetPaths(removed: readonly string[]): void {
  const gone = (path: string): boolean => removed.includes(path);
  selection.selected = selection.selected.filter((path) => !gone(path));
  if (selection.anchor !== null && gone(selection.anchor)) selection.anchor = null;
  const clipboard = selection.clipboard;
  if (clipboard === null) return;
  const paths = clipboard.paths.filter((path) => !gone(path));
  selection.clipboard = paths.length === 0 ? null : { ...clipboard, paths };
}

export function resetSelection(): void {
  selection.selected = [];
  selection.anchor = null;
  selection.clipboard = null;
  selection.editing = null;
  selection.dropTarget = null;
  selection.refocus = null;
  selection.menu = null;
}
