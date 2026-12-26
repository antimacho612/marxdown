import { documentStore, getDocumentText, setDirty, type StoredMeta } from '@/features/document';
import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { getPlatform, type Eol, type ViewMode } from '@/platform';

import { closeTab, isTabDirty, tabMeta, tabsStore, type Tab } from './tabs.svelte';

export interface TabTransfer {
  meta: StoredMeta;
  text: string;
  dirty: boolean;
  eolOverride: Eol | null;
  scrollTop: number;
}

export async function openPathInSatellite(path: string): Promise<boolean> {
  return spawnSatellite({ paths: [path] });
}

/** NOTE: ウィンドウの生成に失敗したときにタブを失わないよう、生成してから閉じる。 */
export async function moveTabToSatellite(id: number, position?: { x: number; y: number }): Promise<boolean> {
  const tab = tabsStore.tabs.find((t) => t.id === id);
  if (tab === undefined) return false;

  const handoff = await prepareHandoff(tab);
  if (handoff === null) return false;

  if (!(await spawnSatellite({ ...handoff, mode: viewStore.mode, ...(position && { position }) }))) return false;
  return releaseMovedTab(id);
}

export type Handoff = { paths: string[] } | { transfer: number };

/** 未保存か無題の文書は、パスだけでは中身が失われるため本文ごと預ける（N-REL-01）。 */
export async function prepareHandoff(tab: Tab): Promise<Handoff | null> {
  const meta = tabMeta(tab);
  const dirty = isTabDirty(tab);
  if (!dirty && meta.path !== null) return { paths: [meta.path] };

  const text = textOf(tab.id, tab.text);
  if (text === null) {
    documentStore.notice = { level: 'warning', message: t.window.textUnavailable };
    return null;
  }

  const payload: TabTransfer = {
    meta,
    text,
    dirty,
    eolOverride: tab.eolOverride,
    scrollTop: tab.scrollTop,
  };

  try {
    return { transfer: await getPlatform().stashTransfer(JSON.stringify(payload)) };
  } catch {
    documentStore.notice = { level: 'error', message: t.window.failed };
    return null;
  }
}

export async function releaseMovedTab(id: number): Promise<boolean> {
  return closeTab(id, { confirm: false, remember: false });
}

export async function takeTabTransfer(id: number): Promise<TabTransfer | null> {
  try {
    const raw = await getPlatform().takeTransfer(id);
    return raw === null ? null : (JSON.parse(raw) as TabTransfer);
  } catch {
    documentStore.notice = { level: 'error', message: t.window.moveFailed };
    return null;
  }
}

/**
 * NOTE: `openDocument` はディスクと一致した状態から始めるため、開いた後に呼ぶ。
 * `setDirty` が合成後の値を求めるため、EOL を先に戻す。
 */
export function restoreTransferredState(transfer: Pick<TabTransfer, 'dirty' | 'eolOverride'>): void {
  documentStore.eolOverride = transfer.eolOverride;
  setDirty(transfer.dirty);
}

function textOf(id: number, held: string | null): string | null {
  if (tabsStore.activeId === id && tabsStore.loadedId === id) return getDocumentText();
  return held;
}

export async function moveCurrentTabToSatellite(): Promise<boolean> {
  const id = tabsStore.activeId;
  if (id === null) return false;
  return moveTabToSatellite(id);
}

async function spawnSatellite(options: {
  paths?: string[];
  transfer?: number;
  mode?: ViewMode;
  position?: { x: number; y: number };
}): Promise<boolean> {
  try {
    await getPlatform().openSatellite(options);
    return true;
  } catch {
    documentStore.notice = { level: 'error', message: t.window.failed };
    return false;
  }
}
