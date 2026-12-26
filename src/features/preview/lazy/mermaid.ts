import type mermaid from 'mermaid';

import { previewElement } from '@/lib/preview-element';
import { sanitizeSvg } from '@/markdown/sanitize';

import '@/styles/preview/mermaid.css';

const STATE = 'mxMermaidState';

type State = 'pending' | 'done' | 'error';

function stateOf(element: HTMLElement): State | undefined {
  return element.dataset[STATE] as State | undefined;
}

/** 常駐するため上限を設ける（N-PERF-06）。 */
const CACHE_LIMIT = 32;

/** NOTE: `initialize` のテーマはモジュール全体の状態のため、図ごとの指定で切り替える。 */
const LIGHT_DIRECTIVE = '%%{init: {"theme": "default"}}%%';

/** 画面に入った図から描画し、描いた SVG を本文の描き直しに備えて控える。 */
export class MermaidDiagrams {
  readonly #cache = new Map<string, string>();
  readonly #sources = new WeakMap<HTMLElement, string>();
  #engine: Promise<typeof mermaid> | null = null;
  #observer: IntersectionObserver | null = null;
  #unwatchTheme: (() => void) | null = null;
  #sequence = 0;

  /** NOTE: `IntersectionObserver` は観測対象を強く参照するため、入れ替えないと外れた要素が解放されない。 */
  observe(container: HTMLElement): void {
    const targets = [...container.querySelectorAll<HTMLElement>('.mx-mermaid')].filter(
      (element) => stateOf(element) === undefined,
    );

    this.#observer?.disconnect();
    if (targets.length === 0) return;

    this.#observer ??= new IntersectionObserver((entries) => this.#onIntersect(entries), { rootMargin: '200px' });
    for (const element of targets) this.#observer.observe(element);
    this.#unwatchTheme ??= watchTheme(() => this.#redraw());
  }

  /** NOTE: 描画のたびに呼ぶとキャッシュが空になり、Split の編集中に全図が再描画される。 */
  readonly release = (): void => {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#unwatchTheme?.();
    this.#unwatchTheme = null;
    this.#cache.clear();
    this.#engine = null;
  };

  async renderForExport(root: HTMLElement, light: boolean): Promise<void> {
    for (const element of root.querySelectorAll<HTMLElement>('.mx-mermaid')) {
      const source = element.textContent ?? '';
      if (source.trim() === '') continue;

      const cached = light ? undefined : this.#cache.get(source);
      if (cached !== undefined) {
        element.innerHTML = cached;
        element.dataset[STATE] = 'done';
        continue;
      }

      // NOTE: Mermaid は描画のたびに `body` へ測定用の要素を置くため、並行させない。
      try {
        // eslint-disable-next-line no-await-in-loop -- 上記
        element.innerHTML = await this.#draw(light ? `${LIGHT_DIRECTIVE}\n${source}` : source);
        element.dataset[STATE] = 'done';
      } catch {
        fallbackToCodeBlock(element, source);
      }
    }
  }

  #onIntersect(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      if (!(element instanceof HTMLElement)) continue;

      this.#observer?.unobserve(element);
      void this.#render(element);
    }
  }

  /** NOTE: 同じ要素を 2 回描画しないよう、`await` の前に印を付ける。 */
  async #render(element: HTMLElement): Promise<void> {
    if (stateOf(element) !== undefined) return;
    element.dataset[STATE] = 'pending';

    const source = element.textContent ?? '';
    if (source.trim() === '') {
      element.dataset[STATE] = 'done';
      return;
    }

    try {
      const cached = this.#cache.get(source);
      const svg = cached ?? (await this.#draw(source));
      if (cached === undefined) {
        if (!element.isConnected) {
          delete element.dataset[STATE];
          return;
        }
        this.#remember(source, svg);
      }
      this.#sources.set(element, source);
      element.innerHTML = svg;
      element.dataset[STATE] = 'done';
    } catch {
      fallbackToCodeBlock(element, source);
    }
  }

  /** DOM に入れる HTML は必ずサニタイズする（ADR-0006）。 */
  async #draw(source: string): Promise<string> {
    this.#sequence += 1;
    const id = `mx-mermaid-${this.#sequence}`;
    try {
      this.#engine ??= initialize();
      const engine = await this.#engine;
      const { svg } = await engine.render(id, source);
      return sanitizeSvg(svg);
    } finally {
      removeScratch(id);
    }
  }

  #remember(source: string, svg: string): void {
    if (this.#cache.size >= CACHE_LIMIT) {
      const oldest = this.#cache.keys().next();
      if (!oldest.done) this.#cache.delete(oldest.value);
    }
    this.#cache.set(source, svg);
  }

  /** NOTE: Mermaid のテーマは `initialize` の時点で SVG に固定されるため、再描画が必要である。 */
  #redraw(): void {
    this.#cache.clear();
    this.#engine = null;

    const container = previewElement();
    if (!container) return;

    for (const element of container.querySelectorAll<HTMLElement>('.mx-mermaid')) {
      if (stateOf(element) !== 'done') continue;

      const source = this.#sources.get(element);
      if (source === undefined) continue;
      element.textContent = source;
      delete element.dataset[STATE];
    }
    this.observe(container);
  }
}

export const mermaidDiagrams = new MermaidDiagrams();

/** NOTE: Mermaid は、失敗すると測定用の要素を `body` に残す。 */
function removeScratch(id: string): void {
  for (const scratch of [document.querySelector(`#${id}`), document.querySelector(`#d${id}`)]) {
    if (scratch?.parentElement === document.body) scratch.remove();
  }
}

function fallbackToCodeBlock(element: HTMLElement, source: string): void {
  const pre = document.createElement('pre');
  const code = document.createElement('code');
  // NOTE: HTML として解釈されないよう `textContent` で設定する。
  code.textContent = source;
  pre.append(code);

  element.replaceChildren(pre);
  element.dataset[STATE] = 'error';
}

async function initialize(): Promise<typeof mermaid> {
  const module = await import('mermaid');
  module.default.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: isDarkSurface() ? 'dark' : 'default',
    fontFamily: readToken('--mx-font-content'),
    // NOTE: `foreignObject` はサニタイザが除去し、ラベルが消えるため使わせない（ADR-0006）。
    // 図種ごとの `flowchart.htmlLabels` では無効にできない。
    htmlLabels: false,
  });
  return module.default;
}

function readToken(name: string): string {
  const root = previewElement() ?? document.documentElement;
  return getComputedStyle(root).getPropertyValue(name).trim();
}

function isDarkSurface(): boolean {
  const root = previewElement();
  if (!root) return false;

  const matched = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(root).backgroundColor);
  if (!matched) return false;

  const [r, g, b] = [Number(matched[1]), Number(matched[2]), Number(matched[3])];
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

function watchTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const preview = previewElement();
  if (preview) observer.observe(preview, { attributes: true, attributeFilter: ['data-mx-theme'] });

  const media = globalThis.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', onChange);

  return () => {
    observer.disconnect();
    media.removeEventListener('change', onChange);
  };
}
