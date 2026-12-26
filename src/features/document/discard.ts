/** `save.ts` は `open.ts` を import するため、循環を避けて保存処理を登録で受け取る。 */
import { getPlatform } from '@/platform';

import { documentStore } from './store.svelte';

let saver: (() => Promise<boolean>) | null = null;

export function registerSaver(save: (() => Promise<boolean>) | null): void {
  saver = save;
}

/** 保存に失敗した場合は `false` を返し、操作を中止させる（N-REL-01）。 */
export async function confirmDiscard(): Promise<boolean> {
  if (!documentStore.isDirty) return true;

  const choice = await getPlatform().confirmDiscard();
  if (choice === 'cancel') return false;
  if (choice === 'discard') return true;

  return (await saver?.()) ?? false;
}

export function resetDiscardGuard(): void {
  saver = null;
}
