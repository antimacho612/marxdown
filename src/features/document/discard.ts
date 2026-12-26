/**
 * 未保存のまま別の文書へ移る前の確認（F-EDIT-03 / N-REL-01）。
 *
 * 表示中の文書を置き換えて開く操作は「閉じる」と同じ結果になるため、`open.ts` の 5 つの入口（argv 転送・ダイアログ・D&D・相対リンク・再読み込み）すべてで確認する。
 *
 * 「保存してから移る」の実体（`saveCurrent`）を直接 import すると、`save.ts` は既に `open.ts` を import しているため循環する。
 * `dirty.ts` / `refresh.ts` と同じ形で、`save.ts` 側から登録させている。
 */
import { getPlatform } from '@/platform';

import { documentStore } from './store.svelte';
import { shownDocument } from './text';

/** 「保存する」が選ばれたときに呼ぶ関数。成否を返す。 */
let saver: (() => Promise<boolean>) | null = null;

/** 保存の実体を登録する。`null` を渡すと解除される。 */
export function registerSaver(save: (() => Promise<boolean>) | null): void {
  saver = save;
}

/**
 * 進めてよいか。ダーティでなければ何も表示せずに `true` を返す。
 *
 * 「保存する」を選んだのに保存が失敗した場合は `false` を返す。
 * 失敗を無視して進むと確認した意味が無くなる（`save.ts` の `saveThenQuit` が終了しないのと同じ判断 / N-REL-01）。
 * 尋ねている間に表示が別の文書へ移った場合と、保存中の編集が残っている場合も `false` を返す。
 */
export async function confirmDiscard(): Promise<boolean> {
  if (!documentStore.isDirty) return true;

  const asked = shownDocument()?.key;
  const choice = await getPlatform().confirmDiscard();
  if (choice === 'cancel' || shownDocument()?.key !== asked) return false;
  if (choice === 'discard') return true;

  // 保存してから進む。保存できるのはフロントだけである（本文は Monaco の `ITextModel` にある）。
  const saved = (await saver?.()) ?? false;
  return saved && !documentStore.isDirty && shownDocument()?.key === asked;
}

/** テスト用。登録済みの保存処理を解除する。 */
export function resetDiscardGuard(): void {
  saver = null;
}
