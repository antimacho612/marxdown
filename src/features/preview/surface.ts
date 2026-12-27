import { nextFrame } from '@/lib/idle';
import { previewElement } from '@/lib/preview-element';
import type { ParseResult } from '@/markdown/protocol';

import { scrollToAnchor } from './anchor';
import { BlockView, type Held, type RenderedBlock } from './blocks';
import { enhance, releasePreviewResources } from './enhance';
import { loadMarp } from './marp';

export interface Landing {
  /** 省略すると、スクロール位置を変えない。 */
  scrollTop?: number;
  anchor?: string;
}

/**
 * `replace` は先頭から段階的に描画する。
 * `extend` は、`replace` で描画した先頭に残りを足す。
 * `patch` は変わったブロックだけを同期で差し替える。
 */
export type RenderMode = 'replace' | 'extend' | 'patch';

export interface RenderOptions {
  mode: RenderMode;
  /** 描画する文書。`scrollTopOf` で、表示中の文書かどうかを調べるために使う。 */
  owner: object;
  baseDir: string;
  /** `replace` でだけ使う。 */
  landing?: Landing;
  /** 文書の先頭だけを描画するときに指定する。残りは `extend` で描画する。 */
  isPartial?: boolean;
}

export interface Rendered {
  paintedAt: number;
  notice: string | null;
  /** 最初の範囲が画面に表示されるフレーム。`patch` では待たない。 */
  framed: Promise<void>;
  /** 最後まで描画すると `true`、途中で別の描画が始まると `false` になる。 */
  done: Promise<boolean>;
}

/** プレビューの描画をすべて受け持つ。文書を開いたか編集したかは区別しない。 */
class PreviewSurface {
  #view: BlockView | null = null;
  #owner: object | null = null;
  #landing: Landing = {};
  #isSlides = false;
  /** 文書の全体を描画し終えるまでの間だけ持つ。 */
  #unfinished: { promise: Promise<void>; resolve: () => void } | null = null;
  #current: object = {};
  readonly #listeners = new Set<() => void>();

  /** 途中で別の描画が始まり、結果を破棄した場合は `null` を返す。 */
  async render(parsed: ParseResult, options: RenderOptions): Promise<Rendered | null> {
    const own = {};
    this.#current = own;
    const mountMarp = parsed.marp ? await loadMarp() : null;
    if (this.#current !== own) return null;

    const view = this.#mount();
    const { container } = view;
    const { mode, baseDir } = options;
    this.#owner = options.owner;
    this.#isSlides = mountMarp !== null;
    if (mode === 'replace') this.#landing = options.landing ?? {};
    if (mode !== 'patch') this.#beginWait();

    let notice: string | null = null;
    let rest: Promise<boolean> | null = null;
    if (parsed.marp && mountMarp) {
      const { scrollTop } = container;
      view.clear();
      ({ notice } = mountMarp(container, parsed.marp, baseDir));
      if (mode === 'patch' && container.scrollTop !== scrollTop) container.scrollTop = scrollTop;
    } else if (mode === 'patch') {
      view.patch(parsed.blocks, parsed.frontMatterHtml);
    } else {
      rest = view[mode](parsed.blocks, parsed.frontMatterHtml);
    }
    const paintedAt = performance.now();

    if (mode === 'patch') {
      this.#finish(container, options);
      return { paintedAt, notice, framed: Promise.resolve(), done: Promise.resolve(true) };
    }

    if (mode === 'replace' && this.#landing.scrollTop !== undefined) container.scrollTop = this.#landing.scrollTop;
    const framed = nextFrame();
    return { paintedAt, notice, framed, done: this.#follow(own, container, options, framed, rest) };
  }

  /** 描画しているのが `owner` でなければ `null` を返す。 */
  scrollTopOf(owner: object): number | null {
    const element = previewElement();
    if (element === null || this.#owner !== owner) return null;
    // 段階的描画の途中では、高さが足りず目的の位置まで動いていない。
    return Math.max(element.scrollTop, this.#landing.scrollTop ?? 0);
  }

  /** 全体の描画が終わるたびに呼ぶ。 */
  onRendered(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** スライドはブロックに分けて描画しないため、ブロックごとの操作ができない。 */
  get isSlides(): boolean {
    return this.#isSlides;
  }

  /** 文書の全体を描画し終えるまで待つ。 */
  async whenComplete(): Promise<void> {
    await this.#unfinished?.promise;
  }

  /** 描画したブロックを文書の順に返す。行番号は、最後に描画した時点のものである。 */
  get blocks(): RenderedBlock[] {
    return this.#view?.blocks ?? [];
  }

  /** ブロックの代わりに `held.element` を表示する。置き場所が無ければ `false` を返す。 */
  hold(held: Held): boolean {
    if (this.#isSlides || previewElement() === null) return false;
    this.#mount().hold(held);
    return true;
  }

  release(): void {
    this.#view?.release();
  }

  clear(): void {
    this.#current = {};
    this.#owner = null;
    this.#landing = {};
    this.#isSlides = false;
    this.#endWait();
    if (previewElement() !== null) this.#mount().clear();
    releasePreviewResources();
  }

  #beginWait(): void {
    if (this.#unfinished !== null) return;
    let resolve = (): void => {};
    const promise = new Promise<void>((onResolve) => {
      resolve = onResolve;
    });
    this.#unfinished = { promise, resolve };
  }

  #endWait(): void {
    this.#unfinished?.resolve();
    this.#unfinished = null;
  }

  #mount(): BlockView {
    const container = previewElement();
    if (container === null) throw new Error('プレビューの要素が見つからない');
    if (this.#view?.container !== container) this.#view = new BlockView(container);
    return this.#view;
  }

  /** NOTE: 最初の表示を遅らせないよう、後処理はフレームの後に行う。 */
  async #follow(
    own: object,
    container: HTMLElement,
    options: RenderOptions,
    framed: Promise<void>,
    rest: Promise<boolean> | null,
  ): Promise<boolean> {
    await framed;
    if (this.#current !== own) return false;
    enhance(container, { baseDir: options.baseDir });
    this.#land(container);

    if ((await rest) === false || this.#current !== own) return false;
    this.#finish(container, options);
    return true;
  }

  #finish(container: HTMLElement, { baseDir, isPartial = false }: RenderOptions): void {
    enhance(container, { baseDir });
    this.#land(container);
    this.#landing = {};
    if (!isPartial) this.#endWait();
    for (const listener of this.#listeners) listener();
  }

  /** 段階的描画では移動先がまだ無いことがあるため、描画が進むたびに呼ぶ。 */
  #land(container: HTMLElement): void {
    const { scrollTop = 0, anchor } = this.#landing;
    if (anchor !== undefined && scrollToAnchor(container, anchor)) this.#landing = {};
    // NOTE: `scrollTop` の読み取りはレイアウトの再計算を伴う。
    else if (scrollTop > 0 && container.scrollTop < scrollTop) container.scrollTop = scrollTop;
  }
}

export const previewSurface = new PreviewSurface();
