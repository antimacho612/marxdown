// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DiscardChoice } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { setDirty } from './dirty';
import { confirmDiscard, registerSaver, resetDiscardGuard } from './discard';

let choice: DiscardChoice = 'cancel';
const confirm = vi.fn(() => Promise.resolve(choice));

beforeEach(() => {
  confirm.mockClear();
  resetDiscardGuard();
  setDirty(false);
  stubPlatform({ lifecycle: { confirmDiscard: confirm } });
});

describe('confirmDiscard', () => {
  it('ダーティでなければ何も尋ねずに進む', async () => {
    expect(await confirmDiscard()).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('「保存しない」なら、そのまま進む', async () => {
    setDirty(true);
    choice = 'discard';

    expect(await confirmDiscard()).toBe(true);
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('「キャンセル」なら進まない', async () => {
    setDirty(true);
    choice = 'cancel';

    expect(await confirmDiscard()).toBe(false);
  });

  it('「保存する」なら保存してから進む', async () => {
    const save = vi.fn(() => {
      setDirty(false);
      return Promise.resolve(true);
    });
    registerSaver(save);
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(true);
    expect(save).toHaveBeenCalledOnce();
  });

  it('保存できても、保存中の編集が残っていれば進まない', async () => {
    registerSaver(() => Promise.resolve(true));
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });

  it('「保存する」を選んで保存に失敗したら、進まない', async () => {
    registerSaver(() => Promise.resolve(false));
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });

  it('保存の実体が登録されていなければ、進まない', async () => {
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });
});
