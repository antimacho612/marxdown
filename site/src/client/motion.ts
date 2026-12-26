const reducedQuery = globalThis.matchMedia('(prefers-reduced-motion: reduce)');

export function prefersReducedMotion(): boolean {
  return reducedQuery.matches;
}

export class Timeline {
  #controller = new AbortController();

  get signal(): AbortSignal {
    return this.#controller.signal;
  }

  get cancelled(): boolean {
    return this.#controller.signal.aborted;
  }

  async wait(ms: number): Promise<void> {
    const { signal } = this.#controller;
    if (signal.aborted) throw new Cancelled();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new Cancelled());
        },
        { once: true },
      );
    });
  }

  cancel(): void {
    this.#controller.abort();
  }
}

export class Cancelled extends Error {
  constructor() {
    super('cancelled');
  }
}

export function play(run: () => Promise<void>): void {
  void (async () => {
    try {
      await run();
    } catch (error) {
      if (!(error instanceof Cancelled)) throw error;
    }
  })();
}

export function whileVisible(
  element: Element,
  enter: () => (() => void) | void,
  options?: IntersectionObserverInit,
): void {
  let leave: (() => void) | void;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && !leave) {
          leave = enter() ?? (() => {});
        } else if (!entry.isIntersecting && leave) {
          leave();
          leave = undefined;
        }
      }
    },
    options ?? { threshold: 0.35 },
  );
  observer.observe(element);
}

export async function typeInto(
  timeline: Timeline,
  target: HTMLElement,
  text: string,
  { delay = 45, jitter = 35 }: { delay?: number; jitter?: number } = {},
): Promise<void> {
  for (const char of text) {
    target.textContent += char;
    await timeline.wait(delay + Math.random() * jitter);
  }
}
