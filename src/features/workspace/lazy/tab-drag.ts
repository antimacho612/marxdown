import { once } from '@/lib/once';
import { getPlatform, type GhostColors, type TabDragGhost } from '@/platform';

/** ウィンドウの外へ引き出したタブに追従する表示。 */
export class TabDrag {
  #away = false;
  #isMoving = false;
  #isBehind = false;
  /** NOTE: 開始より先に追従や終了が処理されると、消したはずの表示が残る。 */
  #queue: Promise<void> = Promise.resolve();

  trackOutside(tab: { name: string; dirty: boolean }): void {
    if (this.#away) {
      void this.#follow();
      return;
    }
    this.#away = true;
    const ghost: TabDragGhost = {
      label: tab.dirty ? `${tab.name} ●` : tab.name,
      colors: ghostColors(),
    };
    void this.#enqueue(() => getPlatform().windows.beginTabDrag(ghost)).catch(() => null);
  }

  returnToWindow(): void {
    if (this.#away) void this.drop();
  }

  /** 離した位置にあるウィンドウを返す。 */
  async drop(): Promise<string | null> {
    this.#away = false;
    this.#isBehind = false;
    try {
      return await this.#enqueue(() => getPlatform().windows.endTabDrag());
    } catch {
      return null;
    }
  }

  async #follow(): Promise<void> {
    if (this.#isMoving) {
      this.#isBehind = true;
      return;
    }
    this.#isMoving = true;
    try {
      await this.#enqueue(() => getPlatform().windows.moveTabDrag());
    } catch {
      // 次に動いたときに追いつく。
    } finally {
      this.#isMoving = false;
    }

    if (!this.#isBehind) return;
    this.#isBehind = false;
    if (this.#away) await this.#follow();
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = after(this.#queue, task);
    this.#queue = settled(next);
    return next;
  }
}

export const tabDrag = new TabDrag();

async function after<T>(previous: Promise<void>, task: () => Promise<T>): Promise<T> {
  await previous;
  return task();
}

async function settled(task: Promise<unknown>): Promise<void> {
  try {
    await task;
  } catch {
    // 失敗は `#enqueue` の呼び出し側が受け取る。
  }
}

function ghostColors(): TabDragGhost['colors'] {
  const style = getComputedStyle(document.documentElement);
  return {
    background: toRgb(style.getPropertyValue('--mx-color-bg'), [255, 255, 255]),
    foreground: toRgb(style.getPropertyValue('--mx-color-fg'), [0, 0, 0]),
    border: toRgb(style.getPropertyValue('--mx-color-accent'), [0, 0, 0]),
  };
}

const pixel = once(() => document.createElement('canvas').getContext('2d', { willReadFrequently: true }));

/** NOTE: 配色はどの色表記でも書けるため、文字列を解釈せず、1 画素描画して読み戻す。 */
function toRgb(css: string, fallback: GhostColors['background']): GhostColors['background'] {
  const probe = pixel();
  if (probe === null) return fallback;

  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = `rgb(${fallback.join(' ')})`;
  probe.fillStyle = css.trim();
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}
