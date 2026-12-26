import { tick } from 'svelte';

import { openLeftPane } from '@/features/panes';
import { LateTarget } from '@/lib/late-target';

export type ExplorerCreate = 'file' | 'folder';

export const explorerFocus = new LateTarget();
export const explorerCreate = new LateTarget<[ExplorerCreate]>();

export async function showExplorer(): Promise<void> {
  openLeftPane();
  await tick();
  explorerFocus.request();
}

export async function createInExplorer(kind: ExplorerCreate): Promise<void> {
  openLeftPane();
  await tick();
  explorerCreate.request(kind);
}

export interface TreeDropHandler {
  over: (x: number, y: number) => boolean;
  drop: (paths: string[], x: number, y: number) => boolean;
  leave: () => void;
}

/** OS からのドロップをファイルツリーで受け取る処理。ツリーを表示していない間は `null` になる。 */
export const treeDrop: { handler: TreeDropHandler | null } = { handler: null };
