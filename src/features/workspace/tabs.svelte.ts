/**
 * NOTE: 本文は複製しない。
 * Monaco の `ITextModel` か `document/text.ts` だけが持つ（ADR-0005）。
 */
import {
  cancelPendingOpen,
  closeDocument,
  confirmDiscard,
  disposeDocumentText,
  documentStore,
  getDocumentText,
  isOpened,
  isTextDirty,
  openDocument,
  openPath,
  previewScrollTop,
  registerBackgroundSave,
  relabelDocumentText,
  toMeta,
  untitledPayload,
  type BackgroundSave,
  type StoredMeta,
  type StoredPayload,
  type UnsavedState,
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

/**
 * NOTE: 表示中のタブの値は `documentStore` にあり、タブ側の値は切り替えのときにしか更新されない（ADR-0005）。
 * 切り替え先を読み込んでいる間は、切り替え元がまだ表示中である。
 */
export function tabMeta(tab: Tab): StoredMeta {
  if (tab.id !== tabsStore.loadedId) return tab.meta;
  return documentStore.meta ?? tab.meta;
}

export function isTabDirty(tab: Tab): boolean {
  if (tab.id === tabsStore.loadedId) return documentStore.isDirty;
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
  options: { restoreScroll?: number; remember?: boolean; unsaved?: UnsavedState } = {},
): Promise<boolean> {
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
    ...(options.unsaved && { unsaved: options.unsaved }),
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

  // NOTE: `openDocument` はアクティブなタブへ結果を書き戻すため、先に切り替えないと元のタブが上書きされる。
  tabsStore.activeId = id;

  // 切り替え先を読み込んでいる間に、まだ表示中の元のタブへ戻ってきた。
  if (tabsStore.loadedId === id) {
    cancelPendingOpen();
    return true;
  }

  // NOTE: 開く途中で `adoptOpened` が初期化するため、先に取り出す。
  const { text: held, textDirty, eolOverride, scrollTop } = target;
  const unsaved = { textDirty, eolOverride };
  const landing = options.anchor === undefined ? { restoreScroll: scrollTop } : { anchor: options.anchor };

  const opened =
    held === null && target.meta.path !== null
      ? await openPath(target.meta.path, {
          resetScroll: false,
          ...landing,
          remember: false,
          unsaved,
          confirm: false,
        })
      : await openDocument(
          { ...target.meta, content: held ?? '' },
          { resetScroll: false, ...landing, remember: false, unsaved },
        );

  if (opened === null) {
    if (tabsStore.loadedId !== id) await dropUnopenable(id);
    return false;
  }
  return isOpened(opened);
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
    await leaveEmpty();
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
  // 別の文書へ移っていれば、このタブは背後に残り、次に表示するときに読み込まれる。
  if (opened === 'superseded') return true;
  if (opened !== null) return dropDuplicate(tab, landing);

  // 表示が切り替わっていなければ、枠を破棄して元へ戻す。
  if (tabsStore.loadedId !== tab.id) await dropUnopenable(tab.id);
  return false;
}

/** 表示を変えずにタブを加える。本文は、そのタブを表示するときに読み込む。 */
export function insertUnloadedTab(path: string, index: number): void {
  const tab: Tab = {
    id: nextId++,
    meta: placeholder(path),
    text: null,
    scrollTop: 0,
    textDirty: false,
    eolOverride: null,
  };
  tabsStore.tabs = insertAt(tabsStore.tabs, tab, index);
}

/** NOTE: パスは Rust 側で正規化されるため、同じファイルかどうかは読み込むまで判定できない。 */
async function dropDuplicate(opened: Tab, landing: { anchor?: string }): Promise<boolean> {
  // 描画を待つ間に編集されていれば、どちらの内容も捨てずに並べる。
  if (tabsStore.loadedId !== opened.id || documentStore.isDirty) return true;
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
    if (tab.id !== tabsStore.loadedId || documentStore.meta === null) continue;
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

/** NOTE: 残したままアクティブにすると、表示は切り替え元のまま、タブの見出しだけが移った状態になる。 */
async function dropUnopenable(id: number): Promise<void> {
  const index = tabsStore.tabs.findIndex((tab) => tab.id === id);
  tabsStore.tabs = tabsStore.tabs.filter((tab) => tab.id !== id);

  disposeDocumentText(id);
  dropHistory(id);

  // 表示中の文書のタブが残っていれば、そこへ戻すだけで表示と一致する。
  if (tabsStore.tabs.some((tab) => tab.id === tabsStore.loadedId)) {
    tabsStore.activeId = tabsStore.loadedId;
    return;
  }

  const neighbor = tabsStore.tabs[index] ?? tabsStore.tabs[index - 1];
  if (neighbor !== undefined) {
    await activateTab(neighbor.id);
    return;
  }

  await leaveEmpty();
}

/** サテライトは空の状態を持たないため、ウィンドウごと閉じる（ADR-0016 §3.3）。 */
async function leaveEmpty(): Promise<void> {
  tabsStore.activeId = null;
  closeDocument();
  if (!isSatellite()) return;

  // NOTE: 未保存の状態が Rust 側に残ったまま閉じると確認が再び表示され、取り消すと空のウィンドウが残る。
  const platform = getPlatform();
  await platform.setDirty(false);
  await platform.closeWindow();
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

/**
 * 別のタブへ移る直前に、表示中の状態をそのタブへ退避する。`nextId` は移る先のタブ。
 * 切り替えを始めた時点ではなく、移る先の読み込みが終わった時点で呼ばれる（`OpenerConfig.beforeSwitch`）。
 * 読み込みを待つ間の編集も退避に含めるためである。
 */
export function stashShown(nextId: number): void {
  const shown = tabsStore.tabs.find((tab) => tab.id === tabsStore.loadedId);
  if (shown === undefined || shown.id === nextId) return;

  shown.meta = tabMeta(shown);
  shown.textDirty = isTextDirty();
  shown.eolOverride = documentStore.eolOverride;
  shown.scrollTop = previewScrollTop();
  shown.text = documentStore.isDirty || shown.meta.path === null ? getDocumentText() : null;
}

registerBackgroundSave(adoptBackgroundSave);

/** 保存を待つ間に背後へ移ったタブへ、保存の結果を反映する。 */
function adoptBackgroundSave({ key, from, content, saved }: BackgroundSave): void {
  const tab = tabsStore.tabs.find((entry) => entry.id === key);
  // 同じタブで別の文書を開いた後なら、反映する先は無い。
  if (tab === undefined || tab.id === tabsStore.loadedId || tab.meta.path !== from) return;

  const eol = tab.eolOverride ?? tab.meta.eol;
  tab.meta = { ...tab.meta, ...saved };
  tab.eolOverride = eol === saved.eol ? null : eol;
  if (saved.path !== null && saved.path !== from) relabelDocumentText(key, saved.path);
  if (tab.text !== content) return;
  tab.textDirty = false;
  if (tab.eolOverride === null) tab.text = null;
}
