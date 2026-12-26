import type { OutlineItem } from '@/markdown/plugins/line-map';

const DETECTION_LINE = 0.15;

const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6';

export interface OutlineFollower {
  /** NOTE: 段階的描画で追加された見出しを観測するため、追加の完了後に呼び直す。 */
  refresh: () => void;
  stop: () => void;
}

export function followHeadings(container: HTMLElement, onActive: (index: number) => void): OutlineFollower {
  if (typeof IntersectionObserver === 'undefined') {
    return { refresh: () => {}, stop: () => {} };
  }

  let indexOf = new WeakMap<Element, number>();
  let passed: boolean[] = [];
  let active = -1;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const index = indexOf.get(entry.target);
        if (index === undefined) continue;
        const bounds = entry.rootBounds;
        passed[index] = bounds === null ? entry.isIntersecting : entry.boundingClientRect.top <= bounds.bottom;
      }
      emit();
    },
    {
      root: container,
      rootMargin: `0px 0px -${(100 - DETECTION_LINE * 100).toFixed(0)}% 0px`,
      threshold: 0,
    },
  );

  function emit(): void {
    let next = -1;
    for (let i = passed.length - 1; i >= 0; i--) {
      if (passed[i] === true) {
        next = i;
        break;
      }
    }
    if (next === active) return;
    active = next;
    onActive(next);
  }

  function refresh(): void {
    const headings = container.querySelectorAll<HTMLElement>(HEADING_SELECTOR);

    observer.disconnect();
    indexOf = new WeakMap();
    passed = passed.slice(0, headings.length);

    for (const [index, heading] of headings.entries()) {
      indexOf.set(heading, index);
      observer.observe(heading);
    }
  }

  refresh();

  return {
    refresh,
    stop: () => observer.disconnect(),
  };
}

/**
 * @param line エディターのカーソル行（1 始まり）。
 * `OutlineItem.line` は 0 始まりである。
 */
export function headingAtLine(items: readonly OutlineItem[], line: number): number {
  let found = -1;
  for (const [index, item] of items.entries()) {
    if (item.line + 1 > line) break;
    found = index;
  }
  return found;
}
