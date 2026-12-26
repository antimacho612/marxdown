/** 常駐するため、閉じたディレクトリの中身は保持しない（N-PERF-06）。 */
import { dirOf } from '@/lib/path';
import { getPlatform, type DirEntry } from '@/platform';

class TreeStore {
  root = $state<string | null>(null);
  expanded = $state<string[]>([]);
  entries = $state<Record<string, DirEntry[]>>({});
  loading = $state<string[]>([]);
  focusPath = $state<string | null>(null);
}

export const treeStore = new TreeStore();

export async function setTreeRoot(root: string | null): Promise<void> {
  if (root === treeStore.root) return;

  treeStore.root = root;
  treeStore.expanded = [];
  treeStore.entries = {};
  treeStore.focusPath = null;
  if (root !== null) await loadDir(root);
}

export function workspaceRoot(path: string | null): string | null {
  if (treeStore.root !== null) return treeStore.root;
  return path === null ? null : dirOf(path);
}

export async function setTreeRootFromFile(path: string | null): Promise<void> {
  if (path === null) return;
  await setTreeRoot(dirOf(path));
}

export async function reloadTree(): Promise<void> {
  const root = treeStore.root;
  if (root === null) return;
  await reloadDirs([root, ...treeStore.expanded]);
}

export async function refreshDirs(dirs: readonly string[]): Promise<void> {
  const root = treeStore.root;
  if (root === null) return;
  const loaded = dirs.filter((dir) => dir === root || treeStore.expanded.includes(dir));
  if (loaded.length > 0) await reloadDirs(loaded);
}

export function collapseAll(): void {
  const root = treeStore.root;
  treeStore.expanded = [];
  treeStore.entries = root === null ? {} : { [root]: treeStore.entries[root] ?? [] };
}

export async function expandDir(path: string): Promise<void> {
  if (treeStore.expanded.includes(path)) return;
  await toggleDir(path);
}

export async function relocateTree(relocate: (path: string) => string | null): Promise<void> {
  if (treeStore.root === null) return;
  treeStore.expanded = treeStore.expanded.map((path) => relocate(path) ?? path);
  const focus = treeStore.focusPath;
  if (focus !== null) treeStore.focusPath = relocate(focus) ?? focus;
  await reloadTree();
}

async function reloadDirs(dirs: readonly string[]): Promise<void> {
  const root = treeStore.root;
  if (root === null) return;

  await Promise.all(dirs.map((dir) => loadDir(dir, true)));

  const kept = [root];
  for (let index = 0; index < kept.length; index += 1) {
    for (const entry of treeStore.entries[kept[index] ?? ''] ?? []) {
      if (!entry.dir || !treeStore.expanded.includes(entry.path)) continue;
      kept.push(entry.path);
    }
  }

  treeStore.expanded = treeStore.expanded.filter((path) => kept.includes(path));
  treeStore.entries = Object.fromEntries(Object.entries(treeStore.entries).filter(([path]) => kept.includes(path)));

  // 除外された項目を指したままにすると、Tab キーで木へ移動できなくなる。
  const focus = treeStore.focusPath;
  if (focus !== null && Object.values(treeStore.entries).every((list) => list.every((entry) => entry.path !== focus))) {
    treeStore.focusPath = null;
  }
}

export async function toggleDir(path: string): Promise<void> {
  if (treeStore.expanded.includes(path)) {
    treeStore.expanded = treeStore.expanded.filter((item) => item !== path);
    const rest = { ...treeStore.entries };
    delete rest[path];
    treeStore.entries = rest;
    return;
  }

  treeStore.expanded = [...treeStore.expanded, path];
  await loadDir(path);
}

async function loadDir(path: string, again = false): Promise<void> {
  if (!again && treeStore.loading.includes(path)) return;
  treeStore.loading = [...treeStore.loading, path];

  try {
    const entries = await getPlatform().explorer.listDir(path, treeStore.root ?? path);
    treeStore.entries = { ...treeStore.entries, [path]: entries };
  } catch {
    treeStore.entries = { ...treeStore.entries, [path]: [] };
  } finally {
    treeStore.loading = treeStore.loading.filter((item) => item !== path);
  }
}

export function resetTree(): void {
  treeStore.root = null;
  treeStore.expanded = [];
  treeStore.entries = {};
  treeStore.loading = [];
  treeStore.focusPath = null;
}
