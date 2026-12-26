/**
 * NOTE: 本文は複製しない。
 * Monaco の `ITextModel` か `document/text.ts` だけが持つ（ADR-0005）。
 */
import {
  closeDocument,
  confirmDiscard,
  disposeDocumentText,
  documentStore,
  getDocumentText,
  isTextDirty,
  openDocument,
  openPath,
  previewScrollTop,
  relabelDocumentText,
  setDirty,
  toMeta,
  untitledPayload,
  type StoredMeta,
  type StoredPayload,
} from '@/features/document';
import { dropHistory } from '@/features/history';
import { isSatellite } from '@/features/view';
import { getPlatform, type Eol } from '@/platform';

export interface Tab {
  readonly id: number;
  meta: StoredMeta;
  /**
   * 退避した本文。
   * ディスクから読み直せるタブと、アクティブなタブでは `null`。
   */
  text: string | null;
  scrollTop: number;
  textDirty: boolean;
  eolOverride: Eol | null;
  temporary?: boolean;
}

class TabsStore {
  tabs = $state<Tab[]>([]);
  activeId = $state<number | null>(null);

  /**
   * NOTE: `activeId` は読み込みの前に切り替わる。
   * 一致しない間、`documentStore.meta` は前のタブの値である。
   */
  loadedId = $state<number | null>(null);

  get active(): Tab | null {
    return this.tabs.find((tab) => tab.id === this.activeId) ?? null;
  }
}

export const tabsStore = new TabsStore();

let nextId = 1;

/** NOTE: アクティブなタブの値は `documentStore` にあり、タブ側の値は切り替えのときにしか更新されない（ADR-0005）。 */
export function tabMeta(tab: Tab): StoredMeta {
  if (tab.id !== tabsStore.activeId || tab.id !== tabsStore.loadedId) return tab.meta;
  return documentStore.meta ?? tab.meta;
}

export function isTabDirty(tab: Tab): boolean {
  if (tab.id === tabsStore.activeId && tab.id === tabsStore.loadedId) return documentStore.isDirty;
  return tab.textDirty || tab.eolOverride !== null;
}

export function targetTabKey(): number {
  const active = tabsStore.active;
  if (active !== null) return active.id;

  const tab: Tab = {
    id: nextId++,
    meta: placeholder(''),
    text: null,
    scrollTop: 0,
    textDirty: false,
    eolOverride: null,
  };
  tabsStore.tabs = [...tabsStore.tabs, tab];
  tabsStore.activeId = tab.id;
  return tab.id;
}

export function adoptOpened(meta: StoredMeta): void {
  const active = tabsStore.active;
  if (active === null) {
    const tab: Tab = { id: nextId++, meta, text: null, scrollTop: 0, textDirty: false, eolOverride: null };
    tabsStore.tabs = [...tabsStore.tabs, tab];
    tabsStore.activeId = tab.id;
    tabsStore.loadedId = tab.id;
    return;
  }

  active.meta = meta;
  active.text = null;
  active.textDirty = false;
  active.eolOverride = null;
  tabsStore.loadedId = active.id;
}

export async function openInNewTab(
  payload: StoredPayload,
  options: { restoreScroll?: number; remember?: boolean } = {},
): Promise<boolean> {
  stashActive();

  const tab: Tab = {
    id: nextId++,
    meta: toMeta(payload),
    text: null,
    scrollTop: options.restoreScroll ?? 0,
    textDirty: false,
    eolOverride: null,
  };
  tabsStore.tabs = [...tabsStore.tabs, tab];
  tabsStore.activeId = tab.id;

  const opened = await openDocument(payload, {
    ...(options.restoreScroll === undefined ? { resetScroll: true } : { restoreScroll: options.restoreScroll }),
    ...(options.remember === false && { remember: false }),
  });
  return opened !== null;
}

export async function openUntitledTab(): Promise<boolean> {
  return openInNewTab(untitledPayload());
}

export async function activateTab(id: number, options: { anchor?: string } = {}): Promise<boolean> {
  if (tabsStore.activeId === id) return true;

  const target = tabsStore.tabs.find((tab) => tab.id === id);
  if (target === undefined) return false;

  const previousId = tabsStore.activeId;
  stashActive();

  // NOTE: `openDocument` はアクティブなタブへ結果を書き戻すため、先に切り替えないと元のタブが上書きされる。
  tabsStore.activeId = id;

  // NOTE: 開く途中で `adoptOpened` が初期化するため、先に取り出す。
  const { text: held, textDirty, eolOverride, scrollTop } = target;
  const landing = options.anchor === undefined ? { restoreScroll: scrollTop } : { anchor: options.anchor };

  const shown = documentStore.meta;

  const opened =
    held === null && target.meta.path !== null
      ? await openPath(target.meta.path, {
          resetScroll: false,
          ...landing,
          remember: false,
          confirm: false,
        })
      : await openDocument(
          { ...target.meta, content: held ?? '' },
          { resetScroll: false, ...landing, remember: false },
        );

  if (opened === null) {
    if (documentStore.meta !== shown) return false;
    await dropUnopenable(id, previousId);
    return false;
  }

  // NOTE: `openDocument` はディスクと一致した状態から始めるため、開いた後に戻す。
  // `setDirty` が合成後の値を求めるため、EOL を先に戻す。
  documentStore.eolOverride = eolOverride;
  setDirty(textDirty);
  target.textDirty = textDirty;
  target.eolOverride = eolOverride;
  return true;
}

export interface CloseTabOptions {
  confirm?: boolean;
  remember?: boolean;
}

export async function closeTab(id: number, options: CloseTabOptions = {}): Promise<boolean> {
  const index = tabsStore.tabs.findIndex((tab) => tab.id === id);
  const target = tabsStore.tabs[index];
  if (target === undefined) return false;

  if (options.confirm !== false && isTabDirty(target)) {
    if (tabsStore.activeId !== id && !(await activateTab(id))) return false;
    if (!(await confirmDiscard())) return false;
  }

  const wasActive = tabsStore.activeId === id;
  if (options.remember !== false) rememberClosed(target, index);
  tabsStore.tabs = tabsStore.tabs.filter((tab) => tab.id !== id);

  disposeDocumentText(id);
  dropHistory(id);

  if (!wasActive) return true;

  const neighbor = tabsStore.tabs[index] ?? tabsStore.tabs[index - 1];
  tabsStore.activeId = null;

  if (neighbor === undefined) {
    // サテライトは空の状態を持たない（F-OPEN-06）。
    if (isSatellite()) {
      void getPlatform().closeWindow();
      return true;
    }
    closeDocument();
    return true;
  }
  return activateTab(neighbor.id);
}

export async function reopenClosedTab(): Promise<boolean> {
  const entry = closed.pop();
  if (entry === undefined) return false;
  return openPathInNewTab(entry.path, { scrollTop: entry.scrollTop, index: entry.index });
}

export async function openPathInNewTab(
  path: string,
  options: { scrollTop?: number; index?: number; remember?: boolean; anchor?: string } = {},
): Promise<boolean> {
  const landing = options.anchor === undefined ? {} : { anchor: options.anchor };
  const existing = tabsStore.tabs.find((tab) => tabMeta(tab).path === path);
  if (existing !== undefined) return activateTab(existing.id, landing);

  const previousId = tabsStore.activeId;
  stashActive();

  const scrollTop = options.scrollTop ?? 0;
  const tab: Tab = {
    id: nextId++,
    meta: placeholder(path),
    text: null,
    scrollTop,
    textDirty: false,
    eolOverride: null,
  };
  tabsStore.tabs = insertAt(tabsStore.tabs, tab, options.index);
  tabsStore.activeId = tab.id;

  const opened = await openPath(path, {
    confirm: false,
    resetScroll: scrollTop === 0,
    ...(scrollTop > 0 && { restoreScroll: scrollTop }),
    ...(options.remember === false && { remember: false }),
    ...landing,
  });
  if (opened !== null) return dropDuplicate(tab, landing);

  tabsStore.tabs = tabsStore.tabs.filter((entry) => entry.id !== tab.id);
  restoreActive(previousId);
  return false;
}

/** NOTE: パスは Rust 側で正規化されるため、同じファイルかどうかは読み込むまで判定できない。 */
async function dropDuplicate(opened: Tab, landing: { anchor?: string }): Promise<boolean> {
  if (tabsStore.loadedId !== opened.id) return true;
  const path = documentStore.meta?.path ?? null;
  const duplicate = tabsStore.tabs.find((tab) => tab.id !== opened.id && tabMeta(tab).path === path);
  if (path === null || duplicate === undefined) return true;

  tabsStore.tabs = tabsStore.tabs.filter((tab) => tab.id !== opened.id);
  disposeDocumentText(opened.id);
  dropHistory(opened.id);
  tabsStore.activeId = null;
  return activateTab(duplicate.id, landing);
}

/** NOTE: 並行に開くと、どのタブがアクティブになるかが定まらない。 */
export async function openPathsInTabs(paths: string[]): Promise<boolean> {
  let opened = false;
  for (const path of paths) {
    // eslint-disable-next-line no-await-in-loop -- 直列に開くこと自体が目的（上記）
    if (await openPathInNewTab(path)) opened = true;
  }
  return opened;
}

export function moveTab(id: number, toIndex: number): boolean {
  const from = tabsStore.tabs.findIndex((tab) => tab.id === id);
  if (from === -1) return false;

  const to = Math.min(Math.max(toIndex, 0), tabsStore.tabs.length - 1);
  if (from === to) return false;

  const next = [...tabsStore.tabs];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return false;
  next.splice(to, 0, moved);
  tabsStore.tabs = next;
  return true;
}

export async function cycleTab(delta: 1 | -1): Promise<boolean> {
  const count = tabsStore.tabs.length;
  if (count < 2) return false;

  const current = tabsStore.tabs.findIndex((tab) => tab.id === tabsStore.activeId);
  const next = tabsStore.tabs[(current + delta + count) % count];
  return next === undefined ? false : activateTab(next.id);
}

export async function selectTabAt(index: number): Promise<boolean> {
  const target = tabsStore.tabs[index - 1];
  return target === undefined ? false : activateTab(target.id);
}

export function relocateTabs(relocate: (path: string) => string | null): void {
  for (const tab of tabsStore.tabs) {
    const meta = tabMeta(tab);
    if (meta.path === null) continue;
    const next = relocate(meta.path);
    if (next === null) continue;

    tab.meta = { ...meta, path: next };
    relabelDocumentText(tab.id, next);
    if (tab.id !== tabsStore.activeId || tab.id !== tabsStore.loadedId || documentStore.meta === null) continue;
    documentStore.meta = { ...documentStore.meta, path: next };
    void getPlatform()
      .watchPath(next)
      .catch(() => {});
  }
  for (const entry of closed) entry.path = relocate(entry.path) ?? entry.path;
}

export function resetTabs(): void {
  tabsStore.tabs = [];
  tabsStore.activeId = null;
  tabsStore.loadedId = null;
  closed.length = 0;
  nextId = 1;
}

async function dropUnopenable(id: number, previousId: number | null): Promise<void> {
  const index = tabsStore.tabs.findIndex((tab) => tab.id === id);
  tabsStore.tabs = tabsStore.tabs.filter((tab) => tab.id !== id);

  disposeDocumentText(id);
  dropHistory(id);

  if (previousId !== null && tabsStore.tabs.some((tab) => tab.id === previousId)) {
    restoreActive(previousId);
    return;
  }

  const neighbor = tabsStore.tabs[index] ?? tabsStore.tabs[index - 1];
  if (neighbor !== undefined) {
    await activateTab(neighbor.id);
    return;
  }

  restoreActive(null);
  closeDocument();
}

function restoreActive(id: number | null): void {
  tabsStore.activeId = id;
  const active = tabsStore.active;
  if (active !== null) active.text = null;
}

const closed: { path: string; scrollTop: number; index: number }[] = [];

const CLOSED_KEPT = 10;

function rememberClosed(tab: Tab, index: number): void {
  const path = tabMeta(tab).path;
  if (path === null) return;
  closed.push({ path, scrollTop: tab.scrollTop, index });
  if (closed.length > CLOSED_KEPT) closed.shift();
}

function insertAt(tabs: Tab[], tab: Tab, index: number | undefined): Tab[] {
  if (index === undefined || index >= tabs.length) return [...tabs, tab];
  return [...tabs.slice(0, index), tab, ...tabs.slice(index)];
}

function placeholder(path: string): StoredMeta {
  return { path, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false };
}

function stashActive(): void {
  const active = tabsStore.active;
  if (active === null) return;

  active.meta = tabMeta(active);
  active.textDirty = isTextDirty();
  active.eolOverride = documentStore.eolOverride;
  active.scrollTop = previewScrollTop();
  active.text = isTabDirty(active) || active.meta.path === null ? getDocumentText() : null;
}
