import { afterEach, describe, expect, it } from 'vitest';

import { MermaidDiagrams } from './mermaid';

const FLOW = 'flowchart LR\n  A[ファイルを開く] -->|はい| B[保存する]';

afterEach(() => {
  document.body.replaceChildren();
});

function preview(background: string, ...sources: string[]): HTMLElement {
  const root = document.createElement('div');
  root.id = 'mx-preview';
  root.style.backgroundColor = background;
  for (const source of sources) {
    const element = document.createElement('div');
    element.className = 'mx-mermaid';
    element.textContent = source;
    root.append(element);
  }
  document.body.append(root);
  return root;
}

function labels(element: Element | undefined): string {
  return [...(element?.querySelectorAll('svg text') ?? [])].map((text) => text.textContent).join(' ');
}

function withoutIds(element: Element | null): string {
  return (element?.getHTML() ?? '').replaceAll(/mx-mermaid-\d+/g, 'id');
}

describe('実際の Mermaid での描画', () => {
  it('ラベルはサニタイズの後も残る', async () => {
    const root = preview(
      'rgb(255, 255, 255)',
      FLOW,
      'journey\n  title 使い方\n  section 起動\n    開く: 5: 利用者',
      '---\nconfig:\n  layout: elk\n---\nflowchart LR\n  A[始点] --> B[終点]',
    );
    await new MermaidDiagrams().renderForExport(root, false);

    const [flow, journey, elk] = root.children;
    for (const label of ['ファイルを開く', 'はい', '保存する']) expect(labels(flow)).toContain(label);
    for (const label of ['使い方', '起動', '開く', '利用者']) expect(labels(journey)).toContain(label);
    for (const label of ['始点', '終点']) expect(labels(elk)).toContain(label);
  });

  it('暗い配色でも、明るい配色を指定した書き出しは明るい図になる', async () => {
    const light = preview('rgb(255, 255, 255)', FLOW);
    await new MermaidDiagrams().renderForExport(light, false);
    light.remove();

    const dark = preview('rgb(30, 30, 30)', FLOW);
    await new MermaidDiagrams().renderForExport(dark, false);
    dark.remove();

    const exported = preview('rgb(30, 30, 30)', FLOW);
    await new MermaidDiagrams().renderForExport(exported, true);

    expect(withoutIds(exported.firstElementChild)).toBe(withoutIds(light.firstElementChild));
    expect(withoutIds(exported.firstElementChild)).not.toBe(withoutIds(dark.firstElementChild));
  });

  it('描画できない記述は残し、`body` に要素を残さない', async () => {
    const root = preview('rgb(255, 255, 255)', 'flowchart LR\n  A[[', FLOW);
    await new MermaidDiagrams().renderForExport(root, false);

    const [broken, flow] = root.children;
    expect(broken?.querySelector('code')?.textContent).toBe('flowchart LR\n  A[[');
    expect(labels(flow)).toContain('保存する');
    expect([...document.body.children]).toEqual([root]);
  });
});
