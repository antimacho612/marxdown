/** NOTE: `id` は記号だけの見出しで空になりうるため、`data-line` を優先する。 */
import { jumpToEditorLine } from '@/features/view';
import type { OutlineItem } from '@/markdown/plugins/line-map';

const PREVIEW_SELECTOR = '#mx-preview';
const HEADINGS = 'h1, h2, h3, h4, h5, h6';

export function jumpToHeading(item: OutlineItem): void {
  // `item.line` は 0 始まり、エディターは 1 始まりである。
  jumpToEditorLine(item.line + 1, { focus: false });

  const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
  const target = findHeading(container, item);
  if (!target) return;

  target.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function findHeading(container: HTMLElement | null, item: OutlineItem): HTMLElement | null {
  if (!container) return null;

  const byLine = container.querySelector<HTMLElement>(`:is(${HEADINGS})[data-line="${item.line}"]`);
  if (byLine) return byLine;

  if (item.slug === '') return null;
  return container.querySelector<HTMLElement>(`:is(${HEADINGS})[id="${cssEscape(item.slug)}"]`);
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** NOTE: jsdom には `CSS.escape` が無い場合がある。 */
function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&');
}
