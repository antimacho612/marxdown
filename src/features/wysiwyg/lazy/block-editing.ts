import type { EditScope } from '@/features/editor';
import {
  currentEditScope,
  focusEditor,
  mountedEditor,
  onHistoryOutsideScope,
  setEditScope,
} from '@/features/editor/lazy/editor';
import { monaco } from '@/features/editor/lazy/monaco';
import { previewSurface } from '@/features/preview';
import { liveRender } from '@/features/workspace';
import { t } from '@/i18n';
import { previewElement } from '@/lib/preview-element';
import { statusMessage } from '@/lib/status-message.svelte';

import { installBlockKeys, type Side } from './block-keys';
import { endOf, hitOf, locateHit } from './pointer';
import { regionAtLine, regionsOf, type Region } from './regions';

type Editor = monaco.editor.IStandaloneCodeEditor;
type BlockScope = Extract<EditScope, { kind: 'block' }>;

interface Destination {
  start: Region;
  /** 省略すると、`start` だけを編集する。 */
  end?: Region;
  /** 範囲を表示した後に呼ぶ。 */
  select: () => monaco.ISelection[];
  /** 動かさずに保つ高さ。省略すると、移る先のブロックの上端を保つ。 */
  anchor?: () => number;
}

const HOST = '#mx-editor';

/** クリックとキーを、編集以外の操作に使う要素。 */
const INTERACTIVE = `${HOST}, button, summary, input, select, textarea, audio, video, .mx-task`;

/** 端の行の前後が見えるように空ける高さ（px）。 */
const REVEAL_MARGIN = 24;

/** プレビューの中で選んだブロックだけを、エディターに置き換えて編集する。 */
export class BlockEditing {
  readonly #editor: Editor;
  readonly #container: HTMLElement;
  readonly #updateKeys: () => void;
  #isActive = false;
  #moving: object | null = null;
  #isRevealing = false;
  #stopHistory: (() => void) | null = null;

  constructor(editor: Editor, container: HTMLElement) {
    this.#editor = editor;
    this.#container = container;
    this.#updateKeys = installBlockKeys(editor, {
      step: (side, keepColumn) => void this.#step(side, keepColumn),
      extend: (side, command) => void this.#extend(side, command),
      goToEdge: (edge) => void this.#goToEdge(edge),
      scrollPage: (direction) => {
        container.scrollTop += direction * container.clientHeight * 0.9;
      },
      leave: () => void this.leave(),
    });
    editor.onDidChangeCursorSelection(() => {
      if (!this.#isActive || this.#scope() === null) return;
      this.#revealSoon();
      // NOTE: Monaco がイベントを通知し終える前に範囲を変えると、ほかの購読者が古い位置を受け取る。
      queueMicrotask(() => {
        this.#followSelection();
      });
    });
    editor.onDidContentSizeChange(() => {
      if (this.#isActive && editor.hasTextFocus()) this.#revealSoon();
    });
  }

  start(): void {
    if (this.#isActive) return;
    this.#isActive = true;
    this.#container.tabIndex = -1;
    this.#container.addEventListener('click', this.#onClick, { capture: true });
    this.#container.addEventListener('keydown', this.#onKeyDown);
    this.#stopHistory = onHistoryOutsideScope(({ end }) => void this.#goToLine(end));
    this.#container.focus({ preventScroll: true });
    if (this.#editor.getModel()?.getValueLength() === 0) void this.resume();
  }

  stop(): void {
    this.#isActive = false;
    this.#moving = null;
    this.#container.removeAttribute('tabindex');
    this.#container.removeEventListener('click', this.#onClick, { capture: true });
    this.#container.removeEventListener('keydown', this.#onKeyDown);
    this.#stopHistory?.();
    this.#stopHistory = null;
  }

  /** カーソルのあるブロックを編集する。 */
  async resume(): Promise<void> {
    const position = this.#editor.getPosition();
    if (position) await this.#goTo(position);
  }

  /** 編集した内容を描画してから、描画した表示に戻す。 */
  async leave(): Promise<void> {
    await this.#whenSettled(() => {
      setEditScope({ kind: 'none' });
      this.#updateKeys();
      this.#container.focus({ preventScroll: true });
    });
  }

  readonly #onClick = (event: MouseEvent): void => {
    const { target } = event;
    if (!(target instanceof Element) || target.closest(INTERACTIVE) !== null) return;
    if (target.closest('a') !== null) {
      if (event.ctrlKey || event.metaKey) return;
      // `links.ts` は、既定の動作が取り消されていれば何もしない。
      event.preventDefault();
    }
    const isExtending = event.shiftKey && this.#scope() !== null;
    if (!isExtending && getSelection()?.isCollapsed === false) return;
    if (previewSurface.isSlides) {
      statusMessage.show(t.status.slidesNotEditable);
      return;
    }

    const hit = hitOf(event, target);
    void this.#move((regions, model) => {
      const found = locateHit(this.#container, model, regions, hit);
      if (found === null) return null;
      const scope = this.#scope();
      const from = this.#editor.getSelection();
      if (isExtending && scope !== null && from !== null) {
        getSelection()?.removeAllRanges();
        const { selectionStartLineNumber, selectionStartColumn } = from;
        const { lineNumber, column } = found.position;
        const selection = new monaco.Selection(selectionStartLineNumber, selectionStartColumn, lineNumber, column);
        return { ...spanOf([asRegion(scope), found.region]), select: () => [selection] };
      }
      return { start: found.region, select: () => [caret(found.position)] };
    });
  };

  readonly #onKeyDown = (event: KeyboardEvent): void => {
    const { target } = event;
    if (event.defaultPrevented || event.isComposing) return;
    if (!(target instanceof Element) || target.closest(`${INTERACTIVE}, a`) !== null) return;

    const hasModifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (key === 'enter' && !hasModifier && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      void this.#editVisible();
    } else if (hasModifier && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault();
      this.#editor.trigger('keyboard', key === 'y' || event.shiftKey ? 'redo' : 'undo', null);
    }
  };

  #scope(): BlockScope | null {
    const scope = currentEditScope();
    return scope.kind === 'block' ? scope : null;
  }

  /** 続けて呼ばれたときは、最後の 1 つだけを実行する。 */
  async #whenSettled(run: () => void): Promise<void> {
    const own = {};
    this.#moving = own;
    // 行番号は描画した時点のものなので、範囲を求める前に編集を描画する。
    await liveRender.settle();
    await previewSurface.whenComplete();
    if (this.#moving !== own) return;
    this.#moving = null;
    run();
  }

  async #move(locate: (regions: Region[], model: monaco.editor.ITextModel) => Destination | null): Promise<void> {
    await this.#whenSettled(() => {
      const model = this.#editor.getModel();
      if (model === null) return;
      const destination = locate(regionsOf(model, previewSurface.blocks), model);
      if (destination !== null) this.#show(destination);
    });
  }

  #show({ start, end = start, select, anchor }: Destination): void {
    const before = anchor?.() ?? topOf(start.head);
    if (setEditScope({ kind: 'block', start: start.start, end: end.end }).kind !== 'block') return;

    this.#editor.setSelections(select());
    this.#updateKeys();
    const after = anchor?.() ?? this.#host()?.getBoundingClientRect().top ?? null;
    if (before !== null && after !== null) this.#container.scrollTop += after - before;
    focusEditor();
    this.#revealSoon();
  }

  #host(): HTMLElement | null {
    return this.#container.querySelector<HTMLElement>(HOST);
  }

  async #goTo(position: monaco.IPosition): Promise<void> {
    await this.#move((regions, model) => {
      const region = regionAtLine(regions, position.lineNumber);
      if (region === undefined) return null;
      const target = position.lineNumber > region.end ? endOf(model, region) : model.validatePosition(position);
      return { start: region, select: () => [caret(target)] };
    });
  }

  async #goToLine(line: number): Promise<void> {
    const model = this.#editor.getModel();
    if (model === null || line > model.getLineCount()) return;
    await this.#goTo({ lineNumber: line, column: model.getLineMaxColumn(line) });
  }

  async #goToEdge(edge: 'first' | 'last'): Promise<void> {
    await this.#move((regions, model) => {
      const region = edge === 'first' ? regions[0] : regions.at(-1);
      if (region === undefined) return null;
      const position = edge === 'first' ? { lineNumber: region.start, column: 1 } : endOf(model, region);
      return { start: region, select: () => [caret(position)] };
    });
  }

  async #step(side: Side, keepColumn: boolean): Promise<void> {
    await this.#move((regions, model) => {
      const region = this.#neighbor(regions, side);
      if (region === undefined) return null;
      const edge = side === 'previous' ? endOf(model, region) : { lineNumber: region.start, column: 1 };
      const position = this.#editor.getPosition();
      const x = position === null ? null : (this.#editor.getScrolledVisiblePosition(position)?.left ?? null);
      return { start: region, select: () => [caret((keepColumn && x !== null && this.#positionAt(edge, x)) || edge)] };
    });
  }

  /** `edge` と同じ表示行で、横の位置が `x` に最も近い位置を返す。 */
  #positionAt(edge: monaco.IPosition, x: number): monaco.IPosition | null {
    this.#editor.render(true);
    const host = this.#host()?.getBoundingClientRect();
    const row = this.#editor.getScrolledVisiblePosition(edge);
    if (host === undefined || row === null) return null;
    return this.#editor.getTargetAtClientPoint(host.left + x, host.top + row.top + row.height / 2)?.position ?? null;
  }

  async #extend(side: Side, command?: string): Promise<void> {
    await this.#move((regions) => {
      const scope = this.#scope();
      const region = this.#neighbor(regions, side);
      if (scope === null || region === undefined) return null;
      return this.#keepingSelections([asRegion(scope), region]);
    });
    if (command !== undefined) this.#editor.trigger('keyboard', command, null);
  }

  #neighbor(regions: Region[], side: Side): Region | undefined {
    const scope = this.#scope();
    if (scope === null) return undefined;
    return side === 'previous'
      ? regions.findLast(({ end }) => end < scope.start)
      : regions.find(({ start }) => start > scope.end);
  }

  #keepingSelections(regions: Region[]): Destination {
    const selections = this.#editor.getSelections() ?? [];
    return { ...spanOf(regions), select: () => selections, anchor: () => this.#caretTop() };
  }

  /** 選択が範囲の外に及んだら、見えない行を編集しないよう、範囲を移すか広げる。 */
  #followSelection(): void {
    const scope = this.#scope();
    const selections = this.#editor.getSelections();
    if (!this.#isActive || scope === null || selections === null) return;
    const first = Math.min(...selections.map(({ startLineNumber }) => startLineNumber));
    const last = Math.max(...selections.map(({ endLineNumber }) => endLineNumber));
    if (first >= scope.start && last <= scope.end) return;

    const [selection] = selections;
    if (selections.length === 1 && selection?.isEmpty() === true) {
      void this.#goTo(selection.getPosition());
      return;
    }
    void this.#move((regions) => {
      const covered = [first, last].map((line) => regionAtLine(regions, line)).filter((region) => region !== undefined);
      return this.#keepingSelections([asRegion(scope), ...covered, { start: first, end: last, head: null }]);
    });
  }

  /** カーソルのあるブロックが画面に無ければ、画面の先頭のブロックを編集する。 */
  async #editVisible(): Promise<void> {
    const view = this.#container.getBoundingClientRect();
    await this.#move((regions, model) => {
      const position = this.#editor.getPosition();
      const current = position === null ? undefined : regionAtLine(regions, position.lineNumber);
      const top = current === undefined ? null : topOf(current.head);
      if (position !== null && current !== undefined && top !== null && top >= view.top && top < view.bottom) {
        const target = position.lineNumber > current.end ? endOf(model, current) : position;
        return { start: current, select: () => [caret(target)] };
      }
      const region =
        regions.find(({ head }) => (topOf(head) ?? Number.NEGATIVE_INFINITY) >= view.top) ?? regions.at(-1);
      if (region === undefined) return null;
      return { start: region, select: () => [caret({ lineNumber: region.start, column: 1 })] };
    });
  }

  #caretTop(): number {
    const position = this.#editor.getPosition();
    const host = this.#host();
    if (position === null || host === null) return 0;
    const { lineNumber, column } = position;
    return (
      host.getBoundingClientRect().top +
      this.#editor.getTopForPosition(lineNumber, column) -
      this.#editor.getScrollTop()
    );
  }

  #revealSoon(): void {
    if (this.#isRevealing) return;
    this.#isRevealing = true;
    requestAnimationFrame(() => {
      this.#isRevealing = false;
      this.#reveal();
    });
  }

  /** NOTE: 編集面は内容と同じ高さで、Monaco は自分の外側をスクロールしないため、プレビューを動かす。 */
  #reveal(): void {
    const model = this.#editor.getModel();
    const selection = this.#editor.getSelection();
    if (!this.#isActive || this.#scope() === null || model === null || selection === null) return;
    if (!selection.isEmpty() && selection.equalsRange(model.getFullModelRange())) return;

    const view = this.#container.getBoundingClientRect();
    const top = this.#caretTop();
    const bottom = top + this.#editor.getOption(monaco.editor.EditorOption.lineHeight);
    if (top < view.top + REVEAL_MARGIN) this.#container.scrollTop -= view.top + REVEAL_MARGIN - top;
    else if (bottom > view.bottom - REVEAL_MARGIN) {
      this.#container.scrollTop += bottom - view.bottom + REVEAL_MARGIN;
    }
  }
}

function caret({ lineNumber, column }: monaco.IPosition): monaco.Selection {
  return new monaco.Selection(lineNumber, column, lineNumber, column);
}

function asRegion({ start, end }: BlockScope): Region {
  return { start, end, head: null };
}

function spanOf(regions: readonly Region[]): { start: Region; end: Region } {
  const start = Math.min(...regions.map((region) => region.start));
  const end = Math.max(...regions.map((region) => region.end));
  return { start: { start, end, head: null }, end: { start, end, head: null } };
}

/** 描画していないか、隠していれば `null` を返す。 */
function topOf(head: ChildNode | null): number | null {
  for (let node: Node | null = head; node !== null; node = node.nextSibling) {
    if (node instanceof Element && node.getClientRects().length > 0) return node.getBoundingClientRect().top;
  }
  return null;
}

const instances = new WeakMap<Editor, BlockEditing>();

/** エディターをマウントしていなければ `null` を返す。 */
export function blockEditing(): BlockEditing | null {
  const editor = mountedEditor();
  const container = previewElement();
  if (editor === null || container === null) return null;
  const existing = instances.get(editor);
  if (existing) return existing;
  const created = new BlockEditing(editor, container);
  instances.set(editor, created);
  return created;
}
