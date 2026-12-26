/** `save.ts` は `open.ts` を import するため、循環を避けて保存処理を登録で受け取る。 */
import { getPlatform } from '@/platform';

import { documentStore } from './store.svelte';
import { shownDocument } from './text';

let saver: (() => Promise<boolean>) | null = null;

export function registerSaver(save: (() => Promise<boolean>) | null): void {
  saver = save;
}

/**
 * 保存に失敗した場合は `false` を返し、操作を中止させる（N-REL-01）。
 * 尋ねている間に表示が別の文書へ移った場合と、保存中の編集が残っている場合も同じ。
 */
export async function confirmDiscard(): Promise<boolean> {
  if (!documentStore.isDirty) return true;

  const asked = shownDocument()?.key;
  const choice = await getPlatform().confirmDiscard();
  if (choice === 'cancel' || shownDocument()?.key !== asked) return false;
  if (choice === 'discard') return true;

  const saved = (await saver?.()) ?? false;
  return saved && !documentStore.isDirty && shownDocument()?.key === asked;
}

export function resetDiscardGuard(): void {
  saver = null;
}
