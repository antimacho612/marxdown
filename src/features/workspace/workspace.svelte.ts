import { isSatellite } from '@/features/view';
import { getPlatform } from '@/platform';

import { closeDocument } from './close';
import { DocumentSession, type StoredMeta } from './document-session.svelte';
import { isOpened, openDocument, scrollTopOf, type OpenResult } from './load';
import { cancelPendingOpen } from './navigation';
import { untitledPayload } from './new';
import { openPath, type OpenOptions } from './open';
import { confirmDiscard } from './save';
import { shown, toMeta, type StoredPayload } from './shown.svelte';
import { disposeDocument, relabelDocument } from './text';

export type Tab = DocumentSession & { meta: StoredMeta };

export interface CloseOptions {
  confirm?: boolean;
  remember?: boolean;
}

interface ClosedTab {
  path: string;
  scrollTop: number;
  index: number;
}

const CLOSED_KEPT = 10;

/** 1 つのウィンドウで開いているタブと、その切り替え。 */
export class Workspace {
  tabs = $state<Tab[]>([]);
  /** NOTE: 選んだ時点で変わる。文書の表示は読み込んだ後に移るため、`shown.session` と一致しない間がある。 */
  activeId = $state<number | null>(null);

  #nextId = 1;
  #closed: ClosedTab[] = [];

  get active(): Tab | null {
    return this.tabs.find((tab) => tab.id === this.activeId) ?? null;
  }

  /** アクティブなタブの文書を置き換えて開く。 */
  async openHere(path: string): Promise<boolean> {
    const { active } = this;
    if (active === null) return this.openPath(path);

    const opened = await openPath(active, path);
    // 切り替え先の読み込みを取り消した後に失敗した場合は、表示中のタブへ戻す。
    if (opened === null && !isShown(active)) this.#returnToShown();
    return isOpened(opened);
  }

  async openViaDialog(): Promise<boolean> {
    const picked = await getPlatform().files.pickFile();
    return picked === null ? false : this.openHere(picked);
  }

  /** 読み込み済みの文書を新しいタブで開く。 */
  async openPayload(payload: StoredPayload, options: OpenOptions = {}): Promise<boolean> {
    const tab = this.#insert(toMeta(payload));
    return (await this.#show(tab, () => openDocument(tab, payload, options))) !== null;
  }

  async openUntitled(): Promise<boolean> {
    return this.openPayload(untitledPayload(), { scrollTop: 0 });
  }

  /** 新しいタブで開く。既に開いているファイルなら、そのタブへ切り替える。 */
  async openPath(
    path: string,
    options: { scrollTop?: number; index?: number; anchor?: string } = {},
  ): Promise<boolean> {
    const { scrollTop = 0, index, ...landing } = options;
    const existing = this.tabs.find((tab) => tab.meta.path === path);
    if (existing !== undefined) return this.activate(existing.id, landing);

    const tab = this.#insert(placeholder(path), index);
    tab.scrollTop = scrollTop;

    const opened = await this.#show(tab, () => openPath(tab, path, { scrollTop, ...landing }));
    if (opened === null) return false;
    // 別の文書へ移っていれば、このタブは背後に残り、次に表示するときに読み込まれる。
    return opened === 'superseded' || this.#dropDuplicate(tab, landing);
  }

  /** NOTE: 並行に開くと、どのタブがアクティブになるかが定まらない。 */
  async openPaths(paths: readonly string[]): Promise<boolean> {
    let opened = false;
    for (const path of paths) {
      // eslint-disable-next-line no-await-in-loop -- 直列に開くこと自体が目的（上記）
      if (await this.openPath(path)) opened = true;
    }
    return opened;
  }

  /** 表示を変えずにタブを加える。本文は、そのタブを表示するときに読み込む。 */
  insertUnloaded(path: string, index: number): void {
    this.#insert(placeholder(path), index);
  }

  async reopenClosed(): Promise<boolean> {
    const entry = this.#closed.pop();
    if (entry === undefined) return false;
    return this.openPath(entry.path, { scrollTop: entry.scrollTop, index: entry.index });
  }

  async activate(id: number, landing: { anchor?: string } = {}): Promise<boolean> {
    if (this.activeId === id) return true;

    const target = this.tabs.find((tab) => tab.id === id);
    if (target === undefined) return false;

    // 切り替え先を読み込んでいる間に、まだ表示中の元のタブへ戻ってきた。
    if (isShown(target)) {
      this.activeId = id;
      cancelPendingOpen();
      return true;
    }

    const { meta, text, textDirty, eolOverride, scrollTop } = target;
    const options = { scrollTop, ...landing, remember: false };

    const opened = await this.#show(target, () =>
      text === null && meta.path !== null
        ? openPath(target, meta.path, options)
        : openDocument(target, { ...meta, content: text ?? '' }, { ...options, unsaved: { textDirty, eolOverride } }),
    );
    return isOpened(opened);
  }

  async cycle(delta: 1 | -1): Promise<boolean> {
    const count = this.tabs.length;
    if (count < 2) return false;

    const current = this.tabs.findIndex((tab) => tab.id === this.activeId);
    const next = this.tabs[(current + delta + count) % count];
    return next === undefined ? false : this.activate(next.id);
  }

  async selectAt(position: number): Promise<boolean> {
    const target = this.tabs[position - 1];
    return target === undefined ? false : this.activate(target.id);
  }

  async goBack(): Promise<void> {
    await this.#travel(-1);
  }

  async goForward(): Promise<void> {
    await this.#travel(1);
  }

  async close(id: number, options: CloseOptions = {}): Promise<boolean> {
    const target = this.tabs.find((tab) => tab.id === id);
    if (target === undefined) return false;

    if (options.confirm !== false && target.isDirty) {
      if (!(await this.activate(id))) return false;
      if (!(await confirmDiscard())) return false;
    }

    const index = this.tabs.indexOf(target);
    if (index === -1) return false;
    if (options.remember !== false) this.#rememberClosed(target, index);
    const wasActive = this.activeId === id;
    this.#remove(target);
    if (wasActive) await this.#showNeighbor(index);
    return true;
  }

  move(id: number, toIndex: number): boolean {
    const from = this.tabs.findIndex((tab) => tab.id === id);
    if (from === -1) return false;

    const to = Math.min(Math.max(toIndex, 0), this.tabs.length - 1);
    if (from === to) return false;

    const next = [...this.tabs];
    const [moved] = next.splice(from, 1);
    if (moved === undefined) return false;
    next.splice(to, 0, moved);
    this.tabs = next;
    return true;
  }

  /** ファイルの移動や名前の変更に合わせて、開いているタブと履歴のパスを付け替える。 */
  relocate(relocate: (path: string) => string | null): void {
    for (const tab of this.tabs) {
      tab.history.relocate(relocate);

      const next = tab.meta.path === null ? null : relocate(tab.meta.path);
      if (next === null) continue;

      tab.meta = { ...tab.meta, path: next };
      relabelDocument(tab, next);
      if (!isShown(tab)) continue;
      void getPlatform()
        .files.watchPath(next)
        .catch(() => {});
    }
    for (const entry of this.#closed) entry.path = relocate(entry.path) ?? entry.path;
  }

  #insert(meta: StoredMeta, index = this.tabs.length): Tab {
    const tab = createTab(this.#nextId++, meta);
    this.tabs = [...this.tabs.slice(0, index), tab, ...this.tabs.slice(index)];
    return tab;
  }

  #remove(tab: Tab): void {
    this.tabs = this.tabs.filter((entry) => entry.id !== tab.id);
    if (this.activeId === tab.id) this.activeId = null;
    disposeDocument(tab);
  }

  /** タブの見出しは先に切り替え、文書の表示は `load` が読み込んだ後に移す。 */
  async #show(tab: Tab, load: () => Promise<OpenResult>): Promise<OpenResult> {
    this.activeId = tab.id;
    const result = await load();
    if (result === null && !isShown(tab)) await this.#dropUnopenable(tab);
    return result;
  }

  /** NOTE: 残したままアクティブにすると、表示は切り替え元のまま、タブの見出しだけが移った状態になる。 */
  async #dropUnopenable(tab: Tab): Promise<void> {
    const index = this.tabs.indexOf(tab);
    this.#remove(tab);
    if (!this.#returnToShown()) await this.#showNeighbor(index);
  }

  #returnToShown(): boolean {
    const shown = this.tabs.find(isShown);
    if (shown === undefined) return false;
    this.activeId = shown.id;
    return true;
  }

  async #showNeighbor(index: number): Promise<void> {
    const neighbor = this.tabs[index] ?? this.tabs[index - 1];
    if (neighbor === undefined) await this.#leaveEmpty();
    else await this.activate(neighbor.id);
  }

  /** サテライトは空の状態を持たないため、ウィンドウごと閉じる（ADR-0016 §3.3）。 */
  async #leaveEmpty(): Promise<void> {
    this.activeId = null;
    closeDocument();
    if (!isSatellite()) return;

    // NOTE: 未保存の状態が Rust 側に残ったまま閉じると確認が再び表示され、取り消すと空のウィンドウが残る。
    const platform = getPlatform();
    await platform.lifecycle.setDirty(false);
    await platform.windows.closeWindow();
  }

  /** NOTE: パスは Rust 側で正規化されるため、同じファイルかどうかは読み込むまで判定できない。 */
  async #dropDuplicate(opened: Tab, landing: { anchor?: string }): Promise<boolean> {
    // 描画を待つ間に編集されていれば、どちらの内容も捨てずに並べる。
    if (!isShown(opened) || opened.isDirty) return true;
    const { path } = opened.meta;
    const duplicate = this.tabs.find((tab) => tab.id !== opened.id && tab.meta.path === path);
    if (path === null || duplicate === undefined) return true;

    this.#remove(opened);
    return this.activate(duplicate.id, landing);
  }

  async #travel(delta: -1 | 1): Promise<void> {
    const tab = this.active;
    const entry = tab?.history.step(delta, scrollTopOf(tab)) ?? null;
    if (tab === null || entry === null) return;

    const opened = await openPath(tab, entry.path, { scrollTop: entry.scrollTop, history: false, remember: false });
    if (!isOpened(opened)) tab.history.revert(delta);
  }

  #rememberClosed(tab: Tab, index: number): void {
    const { path } = tab.meta;
    if (path === null) return;
    this.#closed = [...this.#closed, { path, scrollTop: scrollTopOf(tab), index }].slice(-CLOSED_KEPT);
  }
}

export const workspace = new Workspace();

export function createTab(id: number, meta: StoredMeta): Tab {
  return new DocumentSession(id, meta) as Tab;
}

/** 切り替え先を読み込んでいる間は、切り替え元がまだ表示中である。 */
export function isShown(tab: Tab): boolean {
  return shown.session === tab;
}

function placeholder(path: string): StoredMeta {
  return { path, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false };
}
