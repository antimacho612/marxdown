// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { viewStore } from '@/features/view';

const openEditorSearchLazily = vi.fn((_replace: boolean) => Promise.resolve());
const closeEditorSearchLazily = vi.fn(() => Promise.resolve());
const closePreview = vi.fn();
const openSearchLazily = vi.fn(() => Promise.resolve(closePreview));

vi.mock('@/features/editor', () => ({
  openEditorSearchLazily: (replace: boolean) => openEditorSearchLazily(replace),
  closeEditorSearchLazily: () => closeEditorSearchLazily(),
}));

vi.mock('@/features/preview', () => ({
  openSearchLazily: () => openSearchLazily(),
}));

const { Find } = await import('./find');

let find = new Find();

function focusEditor(): void {
  document.querySelector<HTMLInputElement>('#mx-editor input')?.focus();
}

beforeEach(() => {
  openEditorSearchLazily.mockClear();
  closeEditorSearchLazily.mockClear();
  openSearchLazily.mockClear();
  closePreview.mockClear();
  find = new Find();
  document.body.innerHTML = '<div id="mx-preview"></div><div id="mx-editor"><input /></div>';
  viewStore.mode = 'preview';
});

describe('片面のとき', () => {
  it('Preview では本文検索が開く', async () => {
    await find.open();
    expect(openSearchLazily).toHaveBeenCalled();
    expect(openEditorSearchLazily).not.toHaveBeenCalled();
  });

  it('Edit ではエディター検索が開く', async () => {
    viewStore.mode = 'edit';
    await find.open();
    expect(openEditorSearchLazily).toHaveBeenCalledWith(false);
    expect(openSearchLazily).not.toHaveBeenCalled();
  });

  it('Preview の Ctrl+H は何も開かない', async () => {
    await find.openReplace();
    expect(openEditorSearchLazily).not.toHaveBeenCalled();
    expect(openSearchLazily).not.toHaveBeenCalled();
  });
});

describe('Split ではフォーカスで決まる', () => {
  beforeEach(() => {
    viewStore.mode = 'split';
  });

  it('エディターにフォーカスがあればエディター検索', async () => {
    focusEditor();
    await find.open();
    expect(openEditorSearchLazily).toHaveBeenCalledWith(false);
    expect(openSearchLazily).not.toHaveBeenCalled();
  });

  it('エディターの外にフォーカスがあれば本文検索', async () => {
    await find.open();
    expect(openSearchLazily).toHaveBeenCalled();
    expect(openEditorSearchLazily).not.toHaveBeenCalled();
  });

  it('置換はフォーカスに関わらずエディター', async () => {
    await find.openReplace();
    expect(openEditorSearchLazily).toHaveBeenCalledWith(true);
  });
});

describe('2 つの検索を同時に開かない', () => {
  beforeEach(() => {
    viewStore.mode = 'split';
  });

  it('本文検索 → エディター検索で、本文検索が閉じる', async () => {
    await find.open();
    focusEditor();
    await find.open();
    expect(closePreview).toHaveBeenCalled();
  });

  it('エディター検索 → 本文検索で、エディター検索が閉じる', async () => {
    focusEditor();
    await find.open();
    document.querySelector<HTMLElement>('#mx-editor input')?.blur();
    await find.open();
    expect(closeEditorSearchLazily).toHaveBeenCalled();
  });

  it('エディター検索を一度も開いていなければ、閉じにいかない', async () => {
    await find.open();
    expect(closeEditorSearchLazily).not.toHaveBeenCalled();
  });
});

describe('Preview を離れるとき', () => {
  it('開いていた本文検索を閉じる', async () => {
    await find.open();
    find.closePreview();
    expect(closePreview).toHaveBeenCalledTimes(1);

    find.closePreview();
    expect(closePreview).toHaveBeenCalledTimes(1);
  });

  it('一度も開いていなければ何も起きない', () => {
    expect(() => find.closePreview()).not.toThrow();
  });
});
