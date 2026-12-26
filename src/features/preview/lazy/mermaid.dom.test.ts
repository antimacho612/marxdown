// @vitest-environment jsdom
/** NOTE: jsdom には `getBBox` が無く、実際の Mermaid は図を描画できない。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const renderDiagram = vi.fn();
const initialize = vi.fn();

vi.mock('mermaid', () => ({
  default: {
    initialize: (...args: unknown[]) => initialize(...args),
    render: (id: string, text: string) => renderDiagram(id, text) as Promise<{ svg: string }>,
  },
}));

class FakeObserver {
  static instances: FakeObserver[] = [];
  observed = new Set<Element>();
  disconnected = false;

  constructor(private readonly callback: IntersectionObserverCallback) {
    FakeObserver.instances.push(this);
  }

  observe(element: Element): void {
    this.observed.add(element);
  }

  unobserve(element: Element): void {
    this.observed.delete(element);
  }

  disconnect(): void {
    this.observed.clear();
    this.disconnected = true;
  }

  enter(element: Element): void {
    this.callback([{ isIntersecting: true, target: element } as IntersectionObserverEntry], this as never);
  }
}

function container(...sources: string[]): HTMLElement {
  const root = document.createElement('div');
  root.id = 'mx-preview';
  for (const source of sources) {
    const element = document.createElement('div');
    element.className = 'mx-mermaid';
    element.textContent = source;
    root.append(element);
  }
  document.body.append(root);
  return root;
}

function diagrams(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('.mx-mermaid')];
}

async function enterAll(root: HTMLElement): Promise<void> {
  const observer = FakeObserver.instances.at(-1);
  for (const element of diagrams(root)) observer?.enter(element);
  await vi.waitFor(() => {
    expect(diagrams(root).every((element) => element.dataset['mxMermaidState'] !== 'pending')).toBe(true);
  });
}

beforeEach(() => {
  document.body.replaceChildren();
  FakeObserver.instances = [];
  renderDiagram.mockReset();
  initialize.mockReset();
  vi.stubGlobal('IntersectionObserver', FakeObserver);
});

describe('遅延ロードと監視', () => {
  it('ビューポートに入るまで Mermaid を呼ばない', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();

    const root = container('graph TD;');
    mermaid.observe(root);

    expect(renderDiagram).not.toHaveBeenCalled();
    expect(FakeObserver.instances.at(-1)?.observed.size).toBe(1);
  });

  it('描画したものは監視から外す', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();
    renderDiagram.mockResolvedValue({ svg: '<svg><g></g></svg>' });

    const root = container('graph TD;');
    mermaid.observe(root);
    await enterAll(root);

    expect(FakeObserver.instances.at(-1)?.observed.size).toBe(0);
  });

  it('呼び直すと前の監視を捨てる（`paint` が本文を差し替えるため）', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();

    const first = container('graph TD;');
    mermaid.observe(first);
    first.remove();

    const second = container('graph LR;');
    mermaid.observe(second);

    const observer = FakeObserver.instances.at(-1);
    expect(observer?.observed.size).toBe(1);
    expect([...(observer?.observed ?? [])][0]?.textContent).toBe('graph LR;');
  });

  it('解放すると監視もキャッシュも残らない（N-PERF-06）', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();
    renderDiagram.mockResolvedValue({ svg: '<svg><g></g></svg>' });

    const root = container('graph TD;');
    mermaid.observe(root);
    await enterAll(root);

    mermaid.release();
    expect(FakeObserver.instances.at(-1)?.disconnected).toBe(true);

    const again = container('graph TD;');
    mermaid.observe(again);
    await enterAll(again);
    expect(renderDiagram).toHaveBeenCalledTimes(2);
  });
});

describe('キャッシュ', () => {
  it('同じ記述は描き直さない（Split の打鍵ごとの再描画）', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();
    renderDiagram.mockResolvedValue({ svg: '<svg><g></g></svg>' });

    const first = container('graph TD;');
    mermaid.observe(first);
    await enterAll(first);
    first.remove();

    const second = container('graph TD;');
    mermaid.observe(second);
    await enterAll(second);

    expect(renderDiagram).toHaveBeenCalledTimes(1);
    expect(second.querySelector('svg')).not.toBeNull();
  });
});

describe('描けなかったとき', () => {
  it('コードブロックとして記述を残す（N-REL-04）', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();
    renderDiagram.mockRejectedValue(new Error('Syntax error in text'));

    const root = container('これは Mermaid の記法ではない');
    mermaid.observe(root);
    await enterAll(root);

    const element = diagrams(root)[0];
    expect(element?.dataset['mxMermaidState']).toBe('error');
    expect(element?.querySelector('code')?.textContent).toBe('これは Mermaid の記法ではない');
  });

  it('Mermaid が body に残した図を片付ける', async () => {
    const { MermaidDiagrams } = await import('./mermaid');
    const mermaid = new MermaidDiagrams();

    renderDiagram.mockImplementation((id: string) => {
      const scratch = document.createElement('div');
      scratch.id = id;
      document.body.append(scratch);
      return Promise.reject(new Error('Syntax error in text'));
    });

    const root = container('壊れた記述');
    mermaid.observe(root);
    await enterAll(root);

    expect([...document.body.children].some((child) => child.id.startsWith('mx-mermaid-'))).toBe(false);
  });
});
