import { documentStore } from '@/features/document';
import { t } from '@/i18n';
import { getPlatform, type Rgb, type TabArrival, type TabDragGhost } from '@/platform';

import { prepareHandoff, releaseMovedTab, takeTabTransfer, type TabTransfer } from '../new-window';
import { closeTab, isTabDirty, openInNewTab, openPathsInTabs, tabMeta, tabsStore } from '../tabs.svelte';

/** 移す先が見つからないときにタブを失わないよう、渡してから閉じる。 */
export async function moveTabToWindow(id: number, target: string): Promise<boolean> {
  const tab = tabsStore.tabs.find((t) => t.id === id);
  if (tab === undefined) return false;

  const handoff = await prepareHandoff(tab);
  if (handoff === null) return false;

  try {
    await getPlatform().sendTabToWindow(target, handoff);
  } catch {
    documentStore.notice = { level: 'error', message: t.window.moveFailed };
    return false;
  }
  return releaseMovedTab(id);
}

export async function receiveTab(arrival: TabArrival): Promise<boolean> {
  if (arrival.transfer === null) return openPathsInTabs(arrival.paths);

  const transfer = await takeTabTransfer(arrival.transfer);
  return transfer === null ? false : adopt(transfer);
}

async function adopt(transfer: TabTransfer): Promise<boolean> {
  const { path } = transfer.meta;
  const same = path === null ? undefined : tabsStore.tabs.find((tab) => tabMeta(tab).path === path);

  const opened = await openInNewTab(
    { ...transfer.meta, content: transfer.text },
    {
      restoreScroll: transfer.scrollTop,
      remember: false,
      unsaved: { textDirty: transfer.dirty, eolOverride: transfer.eolOverride },
    },
  );
  if (!opened) return false;

  if (same !== undefined && !isTabDirty(same)) await closeTab(same.id, { confirm: false, remember: false });
  return true;
}

let away = false;

let inFlight = false;

let behind = false;

/** NOTE: 開始より先に追従や終了が処理されると、消したはずの表示が残る。 */
let queue: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = after(queue, task);
  queue = settled(next);
  return next;
}

async function after<T>(previous: Promise<void>, task: () => Promise<T>): Promise<T> {
  await previous;
  return task();
}

async function settled(task: Promise<unknown>): Promise<void> {
  try {
    await task;
  } catch {
    // 失敗は `enqueue` の呼び出し側が受け取る。
  }
}

export function trackOutside(tab: { name: string; dirty: boolean }): void {
  if (away) {
    void follow();
    return;
  }
  away = true;
  const ghost: TabDragGhost = {
    label: tab.dirty ? `${tab.name} ●` : tab.name,
    colors: ghostColors(),
  };
  void enqueue(() => getPlatform().beginTabDrag(ghost)).catch(() => undefined);
}

export function returnToWindow(): void {
  if (!away) return;
  away = false;
  behind = false;
  void enqueue(() => getPlatform().endTabDrag()).catch(() => null);
}

export async function dropOutside(): Promise<string | null> {
  away = false;
  behind = false;
  try {
    return await enqueue(() => getPlatform().endTabDrag());
  } catch {
    return null;
  }
}

async function follow(): Promise<void> {
  if (inFlight) {
    behind = true;
    return;
  }
  inFlight = true;
  try {
    await enqueue(() => getPlatform().moveTabDrag());
  } catch {
    // 次に動いたときに追いつく。
  } finally {
    inFlight = false;
  }

  if (!behind) return;
  behind = false;
  if (away) await follow();
}

function ghostColors(): TabDragGhost['colors'] {
  const style = getComputedStyle(document.documentElement);
  return {
    background: toRgb(style.getPropertyValue('--mx-color-bg'), [255, 255, 255]),
    foreground: toRgb(style.getPropertyValue('--mx-color-fg'), [0, 0, 0]),
    border: toRgb(style.getPropertyValue('--mx-color-accent'), [0, 0, 0]),
  };
}

let probe: CanvasRenderingContext2D | null = null;

/** NOTE: 配色はどの色表記でも書けるため、文字列を解釈せず、1 画素描画して読み戻す。 */
function toRgb(css: string, fallback: Rgb): Rgb {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (probe === null) return fallback;

  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = `rgb(${fallback.join(' ')})`;
  probe.fillStyle = css.trim();
  probe.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}
