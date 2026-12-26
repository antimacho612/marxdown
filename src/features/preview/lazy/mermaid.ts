import type mermaid from 'mermaid';

import { sanitizeSvg } from '@/markdown/sanitize';

import '@/styles/preview/mermaid.css';

const STATE = 'mxMermaidState';

type State = 'pending' | 'done' | 'error';

function stateOf(element: HTMLElement): State | undefined {
  return element.dataset[STATE] as State | undefined;
}

/** 常駐するため上限を設ける（N-PERF-06）。 */
const cache = new Map<string, string>();
const CACHE_LIMIT = 32;

const sources = new WeakMap<HTMLElement, string>();

function remember(source: string, svg: string): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next();
    if (!oldest.done) cache.delete(oldest.value);
  }
  cache.set(source, svg);
}

let engine: Promise<typeof mermaid> | null = null;

let observer: IntersectionObserver | null = null;
let unwatchTheme: (() => void) | null = null;

let sequence = 0;

/** NOTE: `IntersectionObserver` は観測対象を強く参照するため、入れ替えないと外れた要素が解放されない。 */
export function observeMermaid(container: HTMLElement): void {
  const targets = [...container.querySelectorAll<HTMLElement>('.mx-mermaid')].filter(
    (element) => stateOf(element) === undefined,
  );

  observer?.disconnect();
  if (targets.length === 0) return;

  observer ??= new IntersectionObserver(onIntersect, {
    rootMargin: '200px',
  });

  for (const element of targets) observer.observe(element);
  watchTheme();
}

/** NOTE: `paint` のたびに呼ぶとキャッシュが空になり、Split の編集中に全図が再描画される。 */
export function disposeMermaid(): void {
  observer?.disconnect();
  observer = null;
  unwatchTheme?.();
  unwatchTheme = null;
  cache.clear();
  engine = null;
}

function onIntersect(entries: IntersectionObserverEntry[]): void {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const element = entry.target;
    if (!(element instanceof HTMLElement)) continue;

    observer?.unobserve(element);
    void render(element);
  }
}

/** NOTE: `initialize` のテーマはモジュール全体の状態のため、図ごとの指定で切り替える。 */
const LIGHT_DIRECTIVE = '%%{init: {"theme": "default"}}%%';

export async function renderForExport(root: HTMLElement, light: boolean): Promise<void> {
  for (const element of root.querySelectorAll<HTMLElement>('.mx-mermaid')) {
    const source = element.textContent ?? '';
    if (source.trim() === '') continue;

    const cached = light ? undefined : cache.get(source);
    if (cached !== undefined) {
      element.innerHTML = cached;
      element.dataset[STATE] = 'done';
      continue;
    }

    sequence += 1;
    const id = `mx-mermaid-${sequence}`;
    // NOTE: Mermaid は描画のたびに `body` へ測定用の要素を置くため、並行させない。
    try {
      // eslint-disable-next-line no-await-in-loop -- 上記
      const mermaid = await load();
      // eslint-disable-next-line no-await-in-loop -- 上記
      const { svg } = await mermaid.render(id, light ? `${LIGHT_DIRECTIVE}\n${source}` : source);
      element.innerHTML = sanitizeSvg(svg);
      element.dataset[STATE] = 'done';
    } catch {
      fallbackToCodeBlock(element, source);
    } finally {
      removeScratch(id);
    }
  }
}

/** NOTE: 同じ要素を 2 回描画しないよう、`await` の前に印を付ける。 */
async function render(element: HTMLElement): Promise<void> {
  if (stateOf(element) !== undefined) return;
  element.dataset[STATE] = 'pending';

  const source = element.textContent ?? '';
  if (source.trim() === '') {
    element.dataset[STATE] = 'done';
    return;
  }

  const cached = cache.get(source);
  if (cached !== undefined) {
    sources.set(element, source);
    element.innerHTML = cached;
    element.dataset[STATE] = 'done';
    return;
  }

  sequence += 1;
  const id = `mx-mermaid-${sequence}`;

  try {
    const mermaid = await load();
    const { svg } = await mermaid.render(id, source);

    if (!element.isConnected) {
      delete element.dataset[STATE];
      return;
    }

    // DOM に入れる HTML は必ずサニタイズする（ADR-0006）。
    const safe = sanitizeSvg(svg);
    remember(source, safe);
    sources.set(element, source);
    element.innerHTML = safe;
    element.dataset[STATE] = 'done';
  } catch {
    fallbackToCodeBlock(element, source);
  } finally {
    removeScratch(id);
  }
}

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

async function load(): Promise<typeof mermaid> {
  engine ??= initialize();
  return engine;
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

function previewRoot(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#mx-preview');
}

function readToken(name: string): string {
  const root = previewRoot() ?? document.documentElement;
  return getComputedStyle(root).getPropertyValue(name).trim();
}

function isDarkSurface(): boolean {
  const root = previewRoot();
  if (!root) return false;

  const matched = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(root).backgroundColor);
  if (!matched) return false;

  const [r, g, b] = [Number(matched[1]), Number(matched[2]), Number(matched[3])];
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/** NOTE: Mermaid のテーマは `initialize` の時点で SVG に固定されるため、再描画が必要である。 */
function watchTheme(): void {
  if (unwatchTheme !== null) return;

  const observers: MutationObserver[] = [];
  const invalidate = () => resetForTheme();

  const root = new MutationObserver(invalidate);
  root.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  observers.push(root);

  const preview = previewRoot();
  if (preview) {
    const surface = new MutationObserver(invalidate);
    surface.observe(preview, { attributes: true, attributeFilter: ['data-mx-theme'] });
    observers.push(surface);
  }

  const media = globalThis.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', invalidate);

  unwatchTheme = () => {
    for (const each of observers) each.disconnect();
    media.removeEventListener('change', invalidate);
  };
}

function resetForTheme(): void {
  cache.clear();
  engine = null;

  const container = previewRoot();
  if (!container) return;

  for (const element of container.querySelectorAll<HTMLElement>('.mx-mermaid')) {
    if (stateOf(element) !== 'done') continue;

    const source = sources.get(element);
    if (source === undefined) continue;
    element.textContent = source;
    delete element.dataset[STATE];
  }
  observeMermaid(container);
}
