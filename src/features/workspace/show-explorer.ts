import { tick } from 'svelte';

import { openLeftPane } from '@/features/panes';

let focusTree: (() => void) | null = null;

let pending = false;

export function registerExplorerFocus(focus: (() => void) | null): void {
  focusTree = focus;
  if (focus === null || !pending) return;
  pending = false;
  focus();
}

/** NOTE: ファイルツリーは遅延チャンクにあり、初回は Svelte の更新 1 回では間に合わない。 */
export async function showExplorer(): Promise<void> {
  openLeftPane();
  await tick();
  if (focusTree === null) {
    pending = true;
    return;
  }
  focusTree();
}

export type ExplorerCreate = 'file' | 'folder';

let create: ((kind: ExplorerCreate) => void) | null = null;
let pendingCreate: ExplorerCreate | null = null;

export function registerExplorerCreate(run: ((kind: ExplorerCreate) => void) | null): void {
  create = run;
  if (run === null || pendingCreate === null) return;
  const kind = pendingCreate;
  pendingCreate = null;
  run(kind);
}

export async function createInExplorer(kind: ExplorerCreate): Promise<void> {
  openLeftPane();
  await tick();
  if (create === null) {
    pendingCreate = kind;
    return;
  }
  create(kind);
}

export interface TreeDropHandler {
  over: (x: number, y: number) => boolean;
  drop: (paths: string[], x: number, y: number) => boolean;
  leave: () => void;
}

let treeDrop: TreeDropHandler | null = null;

export function registerTreeDrop(handler: TreeDropHandler | null): void {
  treeDrop?.leave();
  treeDrop = handler;
}

export function treeDropHandler(): TreeDropHandler | null {
  return treeDrop;
}
