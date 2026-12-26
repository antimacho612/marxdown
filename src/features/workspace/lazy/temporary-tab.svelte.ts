import { documentStore } from '@/features/document';

import { isShown, workspace } from '../workspace.svelte';

let pending: Promise<boolean> = Promise.resolve(true);

let watching = false;

export function openPathInTemporaryTab(path: string): Promise<boolean> {
  pending = replace(path);
  return pending;
}

export function keepTab(id: number): void {
  const tab = workspace.tabs.find((entry) => entry.id === id);
  if (tab?.temporary) tab.temporary = false;
}

/** NOTE: ダブルクリックの前に 2 回の `click` が届き、仮タブを開き始めているため待つ。 */
export async function keepTabOf(path: string): Promise<void> {
  await pending;
  const tab = workspace.tabs.find((entry) => entry.meta.path === path);
  if (tab !== undefined) keepTab(tab.id);
}

async function replace(path: string): Promise<boolean> {
  if (workspace.tabs.some((tab) => tab.meta.path === path)) return workspace.openPath(path);

  watchEdits();
  const index = workspace.tabs.findIndex((tab) => tab.temporary);
  const before = new Set(workspace.tabs.map((tab) => tab.id));
  if (!(await workspace.openPath(path, index === -1 ? {} : { index }))) return false;

  const opened = workspace.active;
  if (opened === null || before.has(opened.id)) return true;
  opened.temporary = true;
  const stale = workspace.tabs.filter((tab) => tab.temporary && tab.id !== opened.id);
  await Promise.all(stale.map((tab) => workspace.close(tab.id, { remember: false })));
  return true;
}

function watchEdits(): void {
  if (watching) return;
  watching = true;
  $effect.root(() => {
    $effect(() => {
      if (!documentStore.isDirty) return;
      const active = workspace.active;
      if (active?.temporary && isShown(active)) active.temporary = false;
    });
  });
}
