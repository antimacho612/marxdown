// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { EditScope } from '@/features/editor';
import { previewSurface } from '@/features/preview';
import { viewStore } from '@/features/view';
import { DocumentSession, shown } from '@/features/workspace';
import { noticeStore } from '@/lib/notices.svelte';
import type { Bootstrap, DocumentMeta } from '@/platform';

const mountEditorLazily = vi.fn(() => Promise.resolve());
const setSplitSyncLazily = vi.fn((_on: boolean) => Promise.resolve());
const setEditScopeLazily = vi.fn((_scope: EditScope) => Promise.resolve());

vi.mock('@/features/editor', () => ({
  mountEditorLazily: () => mountEditorLazily(),
  preloadEditor: () => Promise.resolve(),
  setEditScopeLazily: (scope: EditScope) => setEditScopeLazily(scope),
  setSplitSyncLazily: (on: boolean) => setSplitSyncLazily(on),
}));

vi.mock('@/features/wysiwyg', () => ({ wysiwyg: { start: () => Promise.resolve(), stop: () => {} } }));

const { cycleMode, decideInitialMode, initMode, mountInitialEditor, setMode, togglePreview, toggleSplit } =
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
  setEditScopeLazily.mockClear();
  document.body.innerHTML = '<div id="mx-preview"></div>';
  await show(shown.session);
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

  it('モードに応じた編集範囲を渡す', async () => {
    await setMode('edit');
    expect(setEditScopeLazily).toHaveBeenLastCalledWith({ kind: 'document' });

    await setMode('split');
    expect(setEditScopeLazily).toHaveBeenLastCalledWith({ kind: 'document' });

    await setMode('wysiwyg');
    expect(setEditScopeLazily).toHaveBeenLastCalledWith({ kind: 'none' });

    await setMode('preview');
    expect(setEditScopeLazily).toHaveBeenLastCalledWith({ kind: 'none' });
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
    shown.session = new DocumentSession(2, meta());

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
    expect(viewStore.mode).toBe('wysiwyg');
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

/** 呼んだ順に、読み込みの完了か失敗を指定できるようにする。 */
function holdMount(): { finish: () => void; fail: () => void } {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  mountEditorLazily.mockImplementationOnce(() => promise);
  return {
    finish: resolve,
    fail: () => {
      reject(new Error('読み込めない'));
    },
  };
}

describe('表示の切り替えを待つ間の操作', () => {
  it('エディターの読み込みを待つ間に Preview を選ぶと、読み込みが終わっても Preview のまま変わらない', async () => {
    const mount = holdMount();
    const edit = setMode('edit');
    await setMode('preview');
    mount.finish();
    await edit;
    expect(viewStore.mode).toBe('preview');
    expect(setEditScopeLazily).not.toHaveBeenCalled();
  });

  it('エディターの読み込みを待つ間に Edit から Split へ選び直すと、最後に選んだ Split になる', async () => {
    const first = holdMount();
    const second = holdMount();
    const edit = setMode('edit');
    const split = setMode('split');
    second.finish();
    await split;
    first.finish();
    await edit;
    expect(viewStore.mode).toBe('split');
  });

  it('エディターの読み込みを待つ間に切り替えのキーをもう一度押すと、Preview に戻る', async () => {
    const mount = holdMount();
    const first = togglePreview();
    await togglePreview();
    mount.finish();
    await first;
    expect(viewStore.mode).toBe('preview');
  });

  it('エディターの読み込みに失敗すると、元の表示のまま残り、もう一度切り替えられる', async () => {
    const mount = holdMount();
    const edit = setMode('edit');
    mount.fail();
    await edit;
    expect(viewStore.mode).toBe('preview');
    expect(document.documentElement.dataset['mxMode']).toBe('preview');
    expect(noticeStore.current?.level).toBe('error');

    await setMode('edit');
    expect(viewStore.mode).toBe('edit');
  });

  it('起動時のエディターを読み込む間に Preview を選ぶと、編集する範囲とスクロールの同期は Preview のものになる', async () => {
    initMode('split');
    const mount = holdMount();
    const initial = mountInitialEditor();
    await setMode('preview');
    mount.finish();
    await initial;
    expect(setEditScopeLazily).toHaveBeenLastCalledWith({ kind: 'none' });
    expect(setSplitSyncLazily).toHaveBeenLastCalledWith(false);
  });

  it('起動時のエディターを読み込めなければ、Preview に切り替わる', async () => {
    initMode('edit');
    const mount = holdMount();
    const initial = mountInitialEditor();
    mount.fail();
    await initial;
    expect(viewStore.mode).toBe('preview');
  });
});
