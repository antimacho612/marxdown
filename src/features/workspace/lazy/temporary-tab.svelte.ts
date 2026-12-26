import { documentStore } from '@/features/document';

import { closeTab, openPathInNewTab, tabMeta, tabsStore } from '../tabs.svelte';

let pending: Promise<boolean> = Promise.resolve(true);

let watching = false;

export function openPathInTemporaryTab(path: string): Promise<boolean> {
  pending = replace(path);
  return pending;
}

export function keepTab(id: number): void {
  const tab = tabsStore.tabs.find((entry) => entry.id === id);
  if (tab?.temporary) tab.temporary = false;
}

/** NOTE: ダブルクリックの前に 2 回の `click` が届き、仮タブを開き始めているため待つ。 */
export async function keepTabOf(path: string): Promise<void> {
  await pending;
  const tab = tabsStore.tabs.find((entry) => tabMeta(entry).path === path);
  if (tab !== undefined) keepTab(tab.id);
}

async function replace(path: string): Promise<boolean> {
  if (tabsStore.tabs.some((tab) => tabMeta(tab).path === path)) return openPathInNewTab(path);

  watchEdits();
  const index = tabsStore.tabs.findIndex((tab) => tab.temporary);
  const before = new Set(tabsStore.tabs.map((tab) => tab.id));
  if (!(await openPathInNewTab(path, index === -1 ? {} : { index }))) return false;

  const opened = tabsStore.active;
  if (opened === null || before.has(opened.id)) return true;
  opened.temporary = true;
  const stale = tabsStore.tabs.filter((tab) => tab.temporary && tab.id !== opened.id);
  await Promise.all(stale.map((tab) => closeTab(tab.id, { remember: false })));
  return true;
}

function watchEdits(): void {
  if (watching) return;
  watching = true;
  $effect.root(() => {
    $effect(() => {
      if (!documentStore.isDirty) return;
      const active = tabsStore.active;
      if (active?.temporary && active.id === tabsStore.loadedId) active.temporary = false;
    });
  });
}
