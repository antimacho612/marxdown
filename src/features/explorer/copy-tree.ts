import { treeStore } from './tree.svelte';

export async function copyTreeLazily(path?: string): Promise<void> {
  const target = path ?? treeStore.root;
  if (target === null) return;

  const { copyTree } = await import('./lazy/actions');
  await copyTree(target);
}
