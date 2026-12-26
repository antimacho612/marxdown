import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { getPlatform, type Eol, type ViewMode } from '@/platform';

import { type StoredMeta } from './document-session.svelte';
import { scrollTopOf } from './load';
import { getDocumentText } from './text';
import { isShown, workspace, type Tab } from './workspace.svelte';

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

export async function moveTabToSatellite(id: number, position?: { x: number; y: number }): Promise<boolean> {
  return handOff(id, (handoff) => spawnSatellite({ ...handoff, mode: viewStore.mode, ...(position && { position }) }));
}

export type Handoff = { paths: string[] } | { transfer: number };

/**
 * タブを別のウィンドウへ渡して閉じる。
 * 渡せなかったときにタブを失わないよう、`send` が成功してから閉じる。
 * 渡している間に編集されていれば、その内容は渡した先に無いため、閉じずに残す（N-REL-01）。
 */
export async function handOff(id: number, send: (handoff: Handoff) => Promise<boolean>): Promise<boolean> {
  const tab = workspace.tabs.find((entry) => entry.id === id);
  if (tab === undefined) return false;

  const before = unsavedOf(tab);
  const handoff = await prepareHandoff(tab, before);
  if (handoff === null || !(await send(handoff))) return false;

  if (JSON.stringify(unsavedOf(tab)) !== JSON.stringify(before)) return true;
  return workspace.close(id, { confirm: false, remember: false });
}

interface Unsaved {
  text: string | null;
  dirty: boolean;
  eolOverride: Eol | null;
}

/** ディスクから読み直せる文書では `null` を返す。 */
function unsavedOf(tab: Tab): Unsaved | null {
  const { isDirty: dirty, eolOverride } = tab;
  if (!dirty && tab.meta.path !== null) return null;
  return { text: isShown(tab) ? getDocumentText() : tab.text, dirty, eolOverride };
}

/** 未保存か無題の文書は、パスだけでは中身が失われるため本文ごと預ける（N-REL-01）。 */
async function prepareHandoff(tab: Tab, unsaved: Unsaved | null): Promise<Handoff | null> {
  const { meta } = tab;
  if (unsaved === null && meta.path !== null) return { paths: [meta.path] };

  const text = unsaved?.text ?? null;
  if (unsaved === null || text === null) {
    noticeStore.current = { level: 'warning', message: t.window.textUnavailable };
    return null;
  }

  const payload: TabTransfer = { meta, ...unsaved, text, scrollTop: scrollTopOf(tab) };

  try {
    return { transfer: await getPlatform().windows.stashTransfer(JSON.stringify(payload)) };
  } catch {
    noticeStore.current = { level: 'error', message: t.window.failed };
    return null;
  }
}

export async function takeTabTransfer(id: number): Promise<TabTransfer | null> {
  try {
    const raw = await getPlatform().windows.takeTransfer(id);
    return raw === null ? null : (JSON.parse(raw) as TabTransfer);
  } catch {
    noticeStore.current = { level: 'error', message: t.window.moveFailed };
    return null;
  }
}

export async function moveCurrentTabToSatellite(): Promise<boolean> {
  const id = workspace.activeId;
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
    await getPlatform().windows.openSatellite(options);
    return true;
  } catch {
    noticeStore.current = { level: 'error', message: t.window.failed };
    return false;
  }
}
