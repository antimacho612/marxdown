import { previewSurface } from '@/features/preview';
import { settingsStore } from '@/features/settings';

import type { BlockScope, EditScope } from '../scope';
import { monaco } from './monaco';
import { blockOptions, editorOptions } from './options';

/** NOTE: 行を隠す API は `monaco.d.ts` に無い。折りたたみと区別するため、`source` を渡す（ADR-0030）。 */
interface LineHider {
  setHiddenAreas: (ranges: monaco.IRange[], source: unknown) => void;
}

type HistoryListener = (lines: { start: number; end: number }) => void;

/** エディターが編集する範囲と、それに応じた置き場所と高さを受け持つ。 */
export class EditSurface {
  readonly #editor: monaco.editor.IStandaloneCodeEditor;
  readonly #host: HTMLElement;
  readonly #home: Comment;
  readonly #tracked: monaco.editor.IEditorDecorationsCollection;
  readonly #historyListeners = new Set<HistoryListener>();
  #kind: EditScope['kind'] = 'none';

  constructor(editor: monaco.editor.IStandaloneCodeEditor, host: HTMLElement) {
    this.#editor = editor;
    this.#host = host;
    this.#home = document.createComment('mx-editor');
    host.before(this.#home);
    this.#tracked = editor.createDecorationsCollection();

    editor.onDidContentSizeChange(() => {
      this.#fit();
    });
    editor.onDidChangeModelContent((event) => {
      const range = this.#range();
      if (range === null) return;
      // NOTE: Monaco は、隠した範囲の 1 行目の直後に増えた行を表示したままにする。範囲を渡し直しても変化なしと判定するため、一度外す。
      if (range.startLineNumber > 1 && event.changes.some((change) => change.range.startLineNumber === 1)) {
        this.#setHidden([]);
      }
      this.#hideOutside(range);
      this.#fit();
      if (event.isUndoing || event.isRedoing) this.#reportHistory(event.changes, range);
    });
  }

  /** `block` は、プレビューに置き場所があるときだけ適用する。無ければ範囲を外し、`none` を返す。 */
  show(scope: EditScope): EditScope {
    this.release();
    this.#kind = scope.kind;
    if (scope.kind === 'block') this.#enter(scope);
    else if (scope.kind === 'document') this.#layoutNextFrame();
    return this.scope;
  }

  /** `block` の行番号は、編集に合わせて動いた後の値になる。 */
  get scope(): EditScope {
    if (this.#kind !== 'block') return { kind: this.#kind };
    const range = this.#range();
    return range === null
      ? { kind: 'none' }
      : { kind: 'block', start: range.startLineNumber, end: range.endLineNumber };
  }

  /** 1 ブロックの範囲を外し、元の場所へ戻す。ほかの範囲では何もしない。 */
  release(): void {
    if (this.#kind !== 'block') return;
    this.#kind = 'none';
    this.#tracked.clear();
    previewSurface.release();
    this.#home.after(this.#host);
    this.#host.style.height = '';
    this.#setHidden([]);
    this.applyOptions();
  }

  /** 範囲の外の行が、元に戻す操作かやり直しで変わったときに呼ぶ。 */
  onHistoryOutside(listener: HistoryListener): () => void {
    this.#historyListeners.add(listener);
    return () => this.#historyListeners.delete(listener);
  }

  applyOptions(): void {
    const { values } = settingsStore;
    this.#editor.updateOptions(this.#kind === 'block' ? blockOptions(values) : editorOptions(values));
  }

  #enter({ start, end }: BlockScope): void {
    const model = this.#editor.getModel();
    if (model === null) {
      this.#kind = 'none';
      return;
    }

    const range = model.validateRange(new monaco.Range(start, 1, end, Number.MAX_SAFE_INTEGER));
    this.#tracked.set([
      {
        range,
        options: { stickiness: monaco.editor.TrackedRangeStickiness.AlwaysGrowsWhenTypingAtEdges },
      },
    ]);
    const held = previewSurface.hold({
      element: this.#host,
      lines: () => {
        const { startLineNumber, endLineNumber } = this.#range() ?? range;
        return { start: startLineNumber - 1, end: endLineNumber - 1 };
      },
      onEvicted: () => {
        this.release();
      },
    });
    if (!held) {
      this.release();
      return;
    }

    this.applyOptions();
    this.#hideOutside(range);
    if (!range.containsPosition(this.#editor.getPosition() ?? { lineNumber: 0, column: 0 })) {
      this.#editor.setPosition(range.getStartPosition());
    }
    this.#fit();
    this.#editor.setScrollTop(0);
  }

  #range(): monaco.Range | null {
    return this.#kind === 'block' ? this.#tracked.getRange(0) : null;
  }

  #hideOutside({ startLineNumber: start, endLineNumber: end }: monaco.Range): void {
    const last = this.#editor.getModel()?.getLineCount() ?? end;
    const outside: monaco.IRange[] = [];
    if (start > 1) outside.push(new monaco.Range(1, 1, start - 1, 1));
    if (end < last) outside.push(new monaco.Range(end + 1, 1, last, 1));
    this.#setHidden(outside);
  }

  #setHidden(ranges: monaco.IRange[]): void {
    (this.#editor as unknown as LineHider).setHiddenAreas(ranges, this);
  }

  #fit(): void {
    if (this.#kind !== 'block') return;
    const height = this.#editor.getContentHeight();
    this.#host.style.height = `${height}px`;
    this.#editor.layout({ width: this.#host.clientWidth, height });
  }

  /**
   * NOTE: `automaticLayout` は非表示の間は動作しない（ADR-0009）。
   * 属性の設定直後はレイアウトが確定していないため、次のフレームで測る。
   */
  #layoutNextFrame(): void {
    requestAnimationFrame(() => {
      if (this.#kind === 'document') this.#editor.layout();
    });
  }

  #reportHistory(changes: readonly monaco.editor.IModelContentChange[], range: monaco.Range): void {
    // `changes` の行番号は変更前のもので、前の変更で増減した行数を足すと変更後の行番号になる。
    let shift = 0;
    for (const { range: before, text } of changes.toSorted((a, b) => a.rangeOffset - b.rangeOffset)) {
      const start = before.startLineNumber + shift;
      const added = text.split('\n').length - 1;
      const end = start + added;
      shift += added - (before.endLineNumber - before.startLineNumber);
      if (start >= range.startLineNumber && end <= range.endLineNumber) continue;
      for (const listener of this.#historyListeners) listener({ start, end });
    }
  }
}
