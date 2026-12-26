// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DiscardChoice, SaveResult } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { setDirty } from './dirty';
import { confirmDiscard } from './save';
import { documentStore } from './store.svelte';
import { setDocumentText } from './text';

let choice: DiscardChoice = 'cancel';
const writeDocument = vi.fn<() => Promise<SaveResult>>();
const confirm = vi.fn(() => Promise.resolve(choice));

beforeEach(() => {
  confirm.mockClear();
  documentStore.meta = {
    path: 'C:/a.md',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 1,
    size: 1,
    readonly: false,
  };
  setDirty(false);
  writeDocument.mockReset().mockResolvedValue({ status: 'saved', mtimeMs: 2, size: 1 });
  stubPlatform({ files: { writeDocument }, lifecycle: { confirmDiscard: confirm } });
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
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(true);
    expect(writeDocument).toHaveBeenCalledOnce();
  });

  it('保存できても、保存中の編集が残っていれば進まない', async () => {
    writeDocument.mockImplementation(() => {
      setDocumentText('保存中の編集');
      return Promise.resolve({ status: 'saved', mtimeMs: 2, size: 1 });
    });
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });

  it('「保存する」を選んで保存に失敗したら、進まない', async () => {
    writeDocument.mockRejectedValue({ kind: 'permission-denied', message: 'x' });
    setDirty(true);
    choice = 'save';

    expect(await confirmDiscard()).toBe(false);
  });
});
