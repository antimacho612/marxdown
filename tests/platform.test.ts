import { describe, expect, it } from 'vitest';

import { getPlatform } from '@/platform';

import { stubPlatform } from './platform';

const original = getPlatform();

describe('テストでの Platform の差し替え', () => {
  it('1 つの用途の 1 メソッドを差し替えても、残りのメソッドとほかの用途は元の実装のままである', () => {
    const pickFile = () => Promise.resolve('a.md');
    stubPlatform({ files: { pickFile } });

    expect(getPlatform()).toEqual({ ...original, files: { ...original.files, pickFile } });
  });

  it('続けて差し替えると、先の差し替えも残る', () => {
    const pickFile = () => Promise.resolve('a.md');
    const pickSavePath = () => Promise.resolve('b.md');
    stubPlatform({ files: { pickFile } });
    stubPlatform({ files: { pickSavePath } });

    expect(getPlatform().files).toMatchObject({ pickFile, pickSavePath });
  });

  it('次のテストが始まるまでに、元の実装へ戻る', () => {
    expect(getPlatform()).toBe(original);
  });
});
