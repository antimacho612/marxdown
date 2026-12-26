// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentSession, documentStore } from '@/features/document';
import { previewSurface } from '@/features/preview';
import { viewStore } from '@/features/view';
import type { Bootstrap, DocumentMeta } from '@/platform';

const mountEditorLazily = vi.fn(() => Promise.resolve());
const setSplitSyncLazily = vi.fn((_on: boolean) => Promise.resolve());
const relayoutEditorLazily = vi.fn(() => Promise.resolve());

vi.mock('@/features/editor', () => ({
  mountEditorLazily: () => mountEditorLazily(),
  preloadEditor: () => Promise.resolve(),
  relayoutEditorLazily: () => relayoutEditorLazily(),
  setSplitSyncLazily: (on: boolean) => setSplitSyncLazily(on),
}));

const { cycleMode, decideInitialMode, initMode, resetMode, setMode, togglePreview, toggleSplit } =
  await import('./mode');

function meta(overrides: Partial<DocumentMeta> = {}): DocumentMeta {
  return {
    path: 'C:/a.md',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 0,
    size: 0,
    readonly: false,
    ...overrides,
  };
}

/** 位置を読み書きできるよう、`session` の文書を描画した状態にする。 */
async function show(session: DocumentSession): Promise<void> {
  const parsed = {
    blocks: ['<p>x</p>'],
    outline: [],
    frontMatter: null,
    frontMatterHtml: null,
    parseMs: 0,
    textStats: { chars: 1, words: 1, readingMinutes: 1 },
  };
  await previewSurface.render(parsed, { mode: 'patch', owner: session, baseDir: '' });
}

function bootstrap(overrides: Partial<Bootstrap> = {}): Bootstrap {
  return { mode: null, ...overrides } as Bootstrap;
}

beforeEach(async () => {
  mountEditorLazily.mockClear();
  relayoutEditorLazily.mockClear();
  resetMode();
  document.body.innerHTML = '<div id="mx-preview"></div>';
  await show(documentStore.session);
  initMode('preview');
});

describe('起動時のモード (F-MODE-07)', () => {
  it('CLI の --mode が最優先', () => {
    expect(decideInitialMode(bootstrap({ mode: 'edit' }), meta())).toBe('edit');
  });

  it('読み取り専用なら Preview', () => {
    expect(decideInitialMode(bootstrap(), meta({ readonly: true }))).toBe('preview');
  });

  it('--mode は読み取り専用より優先する', () => {
    expect(decideInitialMode(bootstrap({ mode: 'edit' }), meta({ readonly: true }))).toBe('edit');
  });

  it('何も無ければ Preview（既定）', () => {
    expect(decideInitialMode(null, null)).toBe('preview');
  });
});

describe('モードの適用', () => {
  it('<html> に data-mx-mode を立てる', async () => {
    await setMode('edit');
    expect(document.documentElement.dataset['mxMode']).toBe('edit');
    expect(viewStore.mode).toBe('edit');
  });

  it('エディターが要るモードでだけチャンクを取りに行く', async () => {
    await setMode('edit');
    expect(mountEditorLazily).toHaveBeenCalledTimes(1);

    await setMode('preview');
    expect(mountEditorLazily).toHaveBeenCalledTimes(1);
  });

  it('同じモードへの切り替えは何もしない', async () => {
    await setMode('preview');
    expect(mountEditorLazily).not.toHaveBeenCalled();
  });

  it('エディターが見えるモードに入ったら器を測り直させる', async () => {
    await setMode('edit');
    expect(relayoutEditorLazily).toHaveBeenCalledTimes(1);

    await setMode('split');
    expect(relayoutEditorLazily).toHaveBeenCalledTimes(2);

    await setMode('preview');
    expect(relayoutEditorLazily).toHaveBeenCalledTimes(2);
  });
});

describe('Preview とのトグル (Ctrl+Shift+V)', () => {
  it('Preview から直前の編集モードへ、また戻る', async () => {
    await togglePreview();
    expect(viewStore.mode).toBe('edit');

    await togglePreview();
    expect(viewStore.mode).toBe('preview');
  });

  it('直前の編集モードを覚えている', async () => {
    await setMode('split');
    await setMode('preview');
    await togglePreview();
    expect(viewStore.mode).toBe('split');
  });
});

describe('スクロール位置の保持', () => {
  it('Preview へ戻ると位置が復元される', async () => {
    const preview = document.querySelector<HTMLElement>('#mx-preview');
    if (!preview) throw new Error('受け皿が無い');

    preview.scrollTop = 320;

    await setMode('edit');
    preview.scrollTop = 0; // `display: none` では、実機の `scrollTop` は 0 になる。

    await setMode('preview');
    expect(preview.scrollTop).toBe(320);
  });

  it('Edit の間に別の文書へ移っていれば、前の文書の位置へ戻さない', async () => {
    const preview = document.querySelector<HTMLElement>('#mx-preview');
    if (!preview) throw new Error('受け皿が無い');

    preview.scrollTop = 320;
    await setMode('edit');
    documentStore.session = new DocumentSession(2, meta());

    await setMode('preview');
    expect(preview.scrollTop).toBe(0);
  });
});

describe('Split (F-MODE-03)', () => {
  it('Ctrl+\\ は Edit との間で切り替える', async () => {
    await setMode('edit');

    await toggleSplit();
    expect(viewStore.mode).toBe('split');

    await toggleSplit();
    expect(viewStore.mode).toBe('edit');
  });

  it('Preview から押すと Split に入る', async () => {
    await toggleSplit();
    expect(viewStore.mode).toBe('split');
  });

  it('Ctrl+Shift+M は順送りする', async () => {
    expect(viewStore.mode).toBe('preview');

    await cycleMode();
    expect(viewStore.mode).toBe('edit');
    await cycleMode();
    expect(viewStore.mode).toBe('split');
    await cycleMode();
    expect(viewStore.mode).toBe('preview');
  });

  it('同期は Split のときだけ動かす', async () => {
    setSplitSyncLazily.mockClear();

    await setMode('split');
    expect(setSplitSyncLazily).toHaveBeenLastCalledWith(true);

    await setMode('edit');
    expect(setSplitSyncLazily).toHaveBeenLastCalledWith(false);
  });

  it('Preview → Split ではスクロール位置を控えない', async () => {
    const preview = document.querySelector<HTMLElement>('#mx-preview');
    if (!preview) throw new Error('受け皿が無い');

    preview.scrollTop = 200;
    await setMode('split');
    expect(preview.scrollTop).toBe(200);

    preview.scrollTop = 640;
    await setMode('edit');
    preview.scrollTop = 0;

    await setMode('split');
    expect(preview.scrollTop).toBe(640);
  });
});

describe('表示の切り替えを待つ間の操作', () => {
  it.todo('エディターの読み込みを待つ間に Preview を選ぶと、Preview のまま残る');
  it.todo('エディターの読み込みを待つ間に Edit から Split へ選び直すと、最後に選んだ Split になる');
  it.todo('エディターの読み込みを待つ間にタブを切り替えると、切り替えた後の文書が編集面に入る');
  it.todo('エディターの読み込みを待つ間に文書を閉じると、閉じた文書の本文が編集面に残らない');
  it.todo('エディターの読み込みに失敗すると、元の表示のまま残り、もう一度切り替えられる');
});

describe('3 つのモードの見た目と動作が変わらない', () => {
  it.todo('Edit、Split、Preview を行き来しても、カーソルとスクロールの位置が残る');
  it.todo('Split では編集面とプレビューのスクロールが同期し、ほかのモードでは同期しない');
});
