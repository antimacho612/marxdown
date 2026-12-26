// @vitest-environment jsdom
/** NOTE: jsdom の rAF は実時間で実行されるため、描画前の状態を確認できるよう差し替える。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { shown } from '@/features/workspace';

import { installCursorReport } from './cursor';
import type { monaco } from './monaco';

type Listener = (e: { position: monaco.IPosition }) => void;

function fakeEditor(initial: monaco.IPosition | null) {
  let listener: Listener | null = null;
  let onModel: (() => void) | null = null;
  let current = initial;
  return {
    editor: {
      getPosition: () => current,
      onDidChangeModel: (fn: () => void) => {
        onModel = fn;
        return { dispose: () => (onModel = null) };
      },
      onDidChangeCursorPosition: (fn: Listener) => {
        listener = fn;
        return { dispose: () => (listener = null) };
      },
    } as unknown as monaco.editor.IStandaloneCodeEditor,
    move(lineNumber: number, column: number): void {
      current = { lineNumber, column };
      listener?.({ position: current });
    },
    switchModel(position: monaco.IPosition | null): void {
      current = position;
      onModel?.();
    },
  };
}

let frames: (() => void)[] = [];

beforeEach(() => {
  frames = [];
  shown.cursor = null;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frames.push(() => fn(0));
    return frames.length;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function flush(): void {
  const pending = frames;
  frames = [];
  for (const run of pending) run();
}

describe('カーソル位置の報告', () => {
  it('載せた時点の位置は、間引きを通さずすぐ入る', () => {
    const { editor } = fakeEditor({ lineNumber: 3, column: 5 });
    installCursorReport(editor);

    expect(shown.cursor).toEqual({ line: 3, column: 5 });
    expect(frames).toHaveLength(0);
  });

  it('1 フレームのあいだに何度動いても、出るのは最後の 1 回だけ', () => {
    const { editor, move } = fakeEditor({ lineNumber: 1, column: 1 });
    installCursorReport(editor);

    move(10, 1);
    move(11, 1);
    move(12, 4);

    expect(shown.cursor).toEqual({ line: 1, column: 1 });
    expect(frames).toHaveLength(1);

    flush();
    expect(shown.cursor).toEqual({ line: 12, column: 4 });
  });

  it('同じ位置に動いた通知では、ストアを書き換えない', () => {
    const { editor, move } = fakeEditor({ lineNumber: 7, column: 2 });
    installCursorReport(editor);
    const first = shown.cursor;

    move(7, 2);
    flush();

    expect(shown.cursor).toBe(first);
  });

  it('別の文書に切り替えると、移動しなくても新しい文書の位置になる', () => {
    const { editor, move, switchModel } = fakeEditor({ lineNumber: 1, column: 1 });
    installCursorReport(editor);
    move(15, 1);
    flush();

    switchModel({ lineNumber: 1, column: 1 });

    expect(shown.cursor).toEqual({ line: 1, column: 1 });
  });

  it('切り替える前に予約した報告は、切り替え後の位置を上書きしない', () => {
    const { editor, move, switchModel } = fakeEditor({ lineNumber: 1, column: 1 });
    installCursorReport(editor);
    move(15, 1);

    switchModel({ lineNumber: 2, column: 3 });
    flush();

    expect(shown.cursor).toEqual({ line: 2, column: 3 });
  });

  it('位置を持たないエディターでは何も出さない', () => {
    const { editor } = fakeEditor(null);
    installCursorReport(editor);

    expect(shown.cursor).toBeNull();
  });
});
