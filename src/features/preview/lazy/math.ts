import { renderToString } from 'katex';

import { sanitizeMath } from '@/markdown/sanitize';

import 'katex/dist/katex.min.css';
import '@/styles/preview/math.css';

/** NOTE: `trust: true` にすると、`\href` などで本文へリンクと `style` を持ち込める（ADR-0006）。 */
const OPTIONS = {
  throwOnError: false,
  trust: false,
  strict: 'ignore',
  maxSize: 100,
  maxExpand: 1000,
} as const;

export function renderMath(element: HTMLElement): void {
  const source = element.textContent ?? '';
  if (source === '') return;

  try {
    const html = renderToString(source, {
      ...OPTIONS,
      displayMode: element.dataset['mxMath'] !== 'inline',
    });
    // DOM に入れる HTML は必ずサニタイズする（ADR-0006）。
    element.innerHTML = sanitizeMath(html);
    element.dataset['mxMathRendered'] = '';
  } catch {
    // `throwOnError: false` は構文の誤りを赤字で描くため、KaTeX が想定しない入力だけがここに来る。
  }
}
