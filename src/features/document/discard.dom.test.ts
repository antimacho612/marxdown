// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setPlatform, type DiscardChoice, type Platform } from '@/platform';

import { confirmDiscard, registerSaver, resetDiscardGuard } from './discard';
import { documentStore } from './store.svelte';

let choice: DiscardChoice = 'cancel';
const confirm = vi.fn(() => Promise.resolve(choice));

beforeEach(() => {
  confirm.mockClear();
  resetDiscardGuard();
  documentStore.isDirty = false;
  setPlatform({ kind: 'web', confirmDiscard: confirm } as unknown as Platform);
});

describe('confirmDiscard', () => {
  it('ダーティでなければ何も尋ねずに進む', async () => {
    expect(await confirmDiscard()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('「保存しない」なら、そのまま進む', async () => {
    documentStore.isDirty = true;
    choice = 'discard';

    expect(await confirmDiscard()).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('「キャンセル」なら進まない', async () => {
    documentStore.isDirty = true;
    choice = 'cancel';

    expect(await confirmDiscard()).toBe(false);
  });

  it('「保存する」なら保存してから進む', async () => {
    const save = vi.fn(() => {
      documentStore.isDirty = false;
      return Promise.resolve(true);
    });
    registerSaver(save);
    documentStore.isDirty = true;
    choice = 'save';

    expect(await confirmDiscard()).toBe(true);
    expect(save).toHaveBeenCalledOnce();
  });

  it('保存できても、保存中の編集が残っていれば進まない', async () => {
    registerSaver(() => Promise.resolve(true));
    documentStore.isDirty = true;
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });

  it('「保存する」を選んで保存に失敗したら、進まない', async () => {
    registerSaver(() => Promise.resolve(false));
    documentStore.isDirty = true;
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });

  it('保存の実体が登録されていなければ、進まない', async () => {
    documentStore.isDirty = true;
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });
});
