/**
 * タブ（F-NAV-01, 02）。
 *
 * ここにあるのはモデルと、開く・切り替える・閉じるの操作である。
 * 表示は `TabStrip.svelte` が担当する。
 *
 * アクティブなタブは本文を持たない。
 * 本文の真実はエディターがマウントされていれば Monaco の `ITextModel`、そうでなければ `document/text.ts` であり、ここに複製すると 1 打鍵ごとに巨大な文字列がリアクティビティを通過する（ADR-0005）。
 * 保持するのは非アクティブのタブだけで、切り替えのときに退避する。
 * この不変条件は `tabs.dom.test.ts` が機械的に検証する。
 *
 * Preview の DOM は保持しない。切り替えのたびに破棄して再描画する。
 * パースは十分に速く、タブの枚数に比例してメモリが増えない形を優先している。
 *
 * Undo 履歴はタブごとの `ITextModel` が持つ（`features/editor/lazy/editor.ts`）。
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

/**
 * 1 枚のタブ。
 *
 * `id` で同一視する。パスは同一性に使えない（`Save As` で変わり、無題の文書では `null` になる）。
 */
export interface Tab {
  readonly id: number;
  meta: StoredMeta;
  /**
   * 退避してある本文。アクティブなタブでは常に `null`。
   *
   * 非アクティブのタブでも、ディスクと一致していて読み直せるものは持たない。
   * 枚数ぶんの本文を保持すると、開いたファイルの合計サイズがそのままメモリに加算される（N-PERF-06）。
   * 保持するのは失うと戻せないもの、すなわち未保存の変更と無題の文書だけである。
   */
  text: string | null;
  /** Preview のスクロール位置。切り替えて戻ったときに同じ位置から読み始められるようにする。 */
  scrollTop: number;
  /** 本文がディスクと違うか。EOL の変換とは分けて持つ（`document/dirty.ts`）。 */
  textDirty: boolean;
  /** 保存時に書き戻す EOL の希望（F-EDIT-14）。 */
  eolOverride: Eol | null;
  /** 仮タブか（ADR-0025）。開く・置き換える・固定する処理は `lazy/temporary-tab.svelte.ts` にある。 */
  temporary?: boolean;
}

class TabsStore {
  tabs = $state<Tab[]>([]);
  activeId = $state<number | null>(null);

  /**
   * `documentStore.meta` が実際にどのタブの内容と同期しているか。
   *
   * `activateTab` はディスクから読み直す間も先に `activeId` を新しいタブへ移すため（`activateTab` 内のコメント参照）、読み込みが終わるまで `documentStore.meta` は前のタブの値のままになる。
   * これが `activeId` と食い違っている間は `documentStore.meta` を信用しない（`tabMeta`）。
   */
  loadedId = $state<number | null>(null);

  /** いま表示しているタブ。1 枚も開いていなければ `null`（Welcome 画面）。 */
  get active(): Tab | null {
    return this.tabs.find((tab) => tab.id === this.activeId) ?? null;
  }
}

/** タブの一覧とアクティブなタブ。モジュールの singleton として共有する。 */
export const tabsStore = new TabsStore();

let nextId = 1;

/**
 * そのタブのメタ情報。
 *
 * 表示中のタブだけはストアを見る。切り替え先を読み込んでいる間は、切り替え元がまだ表示中である（`loadedId`）。
 * `Save As`（`document/save.ts`）は保存先とサイズをストアへ直接書き戻すため、タブ側の値は古くなる。
 * 本文・ダーティと同じく、いま表示しているものの真実はタブの外にある（ADR-0005）。
 *
 * 古いまま使うと、切り替えて戻ったときに保存前のファイルを開き直すことになる。
 * `loadedId` が無いと、切り替え直後の読み込み中に前のタブのメタ情報が新しいタブのものとして一瞬表示される。
 */
export function tabMeta(tab: Tab): StoredMeta {
  if (tab.id !== tabsStore.loadedId) return tab.meta;
  return documentStore.meta ?? tab.meta;
}

/**
 * 未保存の変更があるか。タブに付ける印（`●`）と、閉じるときに尋ねるかはこれで決まる。
 *
 * 表示中のタブだけはストアを見る（`tabMeta`）。
 * タブ側の値は切り替えのときにしか更新されないため（`stashShown`）、打鍵しても古いままである。
 * 本文と同じく、いま表示しているものの真実はタブの外にある（ADR-0005）。
 */
export function isTabDirty(tab: Tab): boolean {
  if (tab.id === tabsStore.loadedId) return documentStore.isDirty;
  return tab.textDirty || tab.eolOverride !== null;
}

/**
 * 開く先のタブ。無ければここで作る（`OpenerConfig.targetKey`）。
 *
 * 作る場面は起動直後の 1 枚目だけである。
 * 2 枚目以降はタブ側が先にアクティブを移してから開く（`activateTab` / `openPathInNewTab`）。
 * 中身は直後に `adoptOpened` が入れる。
 */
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

/**
 * 表示が切り替わった文書をアクティブなタブへ反映する。`configureOpener` の `onSwitched` から呼ばれる。
 *
 * 1 枚も無ければここで作る。
 * 起動経路（`app/bootstrap.ts`）に「最初のタブを作る」処理を置かずに済むようにしてあり、開いた結果が必ず 1 枚のタブとして現れる。
 *
 * 退避してあった本文とダーティの状態は破棄する。表示中はストアとエディターの側にある。
 */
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

/**
 * 新しいタブとして開く（argv 転送・D&D・複数選択・別のウィンドウから移されてきたタブが使う）。
 *
 * 現在のタブは退避してから残す。
 * 未保存の確認（`confirmDiscard`）は通さない。破棄するものが無く、いまの内容はタブとして残るためである。
 *
 * `restoreScroll` を渡すとその位置から、渡さなければ先頭から表示する。
 * `remember: false` は最近開いたファイルに加えない（移動であって「開いた」ではない場合）。
 */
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
    // 位置を戻すときは先頭へ戻さない。両方を指定することはできない（`OpenOptions.restoreScroll`）。
    ...(options.restoreScroll === undefined ? { resetScroll: true } : { restoreScroll: options.restoreScroll }),
    ...(options.remember === false && { remember: false }),
    ...(options.unsaved && { unsaved: options.unsaved }),
  });
  return opened !== null;
}

/**
 * 無題の文書を新しいタブで開く（`Ctrl+N` / F-OPEN-03）。
 *
 * 開いた後に編集できるモードへ移すのは呼び出し側（`app/commands.ts`）である。
 * 空の本文は Preview では読めないが、モードの切り替えはこの feature の関心ではない。
 */
export async function openUntitledTab(): Promise<boolean> {
  return openInNewTab(untitledPayload());
}

/**
 * タブを切り替える。既にアクティブなら何もしない。
 *
 * 本文は、退避してあればそれを、無ければディスクから読み直す。
 * 読み直す側が既定なのは、クリーンなタブが本文を保持しないためである（`Tab.text`）。
 * 読み直しは外部変更を反映することにもなる。監視は表示中の文書にしか登録されていないため（N-PERF-05）、背後のタブは古くなりうる。
 *
 * 読み直せなかったタブ（外部で削除・リネームされたファイル）は取り除く（`dropUnopenable`）。
 *
 * `anchor` を渡すと、前回のスクロール位置ではなくその見出しへ移動する（`./other.md#section` のリンク）。
 * 既にアクティブなタブでは何もしない。同じ文書の中の移動はリンクの側で行う（`preview/links.ts`）。
 */
export async function activateTab(id: number, options: { anchor?: string } = {}): Promise<boolean> {
  if (tabsStore.activeId === id) return true;

  const target = tabsStore.tabs.find((tab) => tab.id === id);
  if (target === undefined) return false;

  // 開く前に移す。
  // `openDocument` は「アクティブなタブ」へ結果を書き戻すため、ここが古いままだと切り替え元のタブが上書きされる。
  tabsStore.activeId = id;

  // 切り替え先を読み込んでいる間に、まだ表示中の元のタブへ戻ってきた。
  if (tabsStore.loadedId === id) {
    cancelPendingOpen();
    return true;
  }

  // 退避してあった値は開く前に読む。
  // 開く途中で `adoptOpened` が破棄するため、後から読むと消えている。
  const { text: held, textDirty, eolOverride, scrollTop } = target;
  const unsaved = { textDirty, eolOverride };
  // 位置の復元と見出しへの移動は同時に指定できない（`OpenOptions.anchor`）。
  const landing = options.anchor === undefined ? { restoreScroll: scrollTop } : { anchor: options.anchor };

  const opened =
    held === null && target.meta.path !== null
      ? await openPath(target.meta.path, {
          resetScroll: false,
          ...landing,
          remember: false,
          unsaved,
          // 破棄するものは無い。切り替え元はタブとして残る（`OpenOptions.confirm`）。
          confirm: false,
        })
      : await openDocument(
          { ...target.meta, content: held ?? '' },
          { resetScroll: false, ...landing, remember: false, unsaved },
        );

  if (opened === null) {
    // 表示が切り替わっていれば、失敗したのは描画であり文書は読み込まれている。タブはそのままにする。
    if (tabsStore.loadedId !== id) await dropUnopenable(id);
    return false;
  }
  return isOpened(opened);
}

/** `closeTab` の振る舞いの差を表す。 */
export interface CloseTabOptions {
  /**
   * 未保存の変更を破棄してよいか尋ねるか。既定 true（F-EDIT-03）。
   *
   * false にするのは、破棄するものが無いことが呼び出し側で分かっている場合だけである（`OpenOptions.confirm` と同じ判断）。
   * サテライトへ本文ごと移す経路がこれにあたる。移した先に同じ内容が開いているため、ここで尋ねると同じものを 2 回確認することになる。
   */
  confirm?: boolean;
  /**
   * 閉じたタブを「開き直せる」一覧に加えるか。既定 true（`Ctrl+Shift+T`）。
   *
   * false にするのは、そのタブが消えたのではなく移動した場合である。
   * 別のウィンドウで開いているものを「閉じたタブ」として復活させると、同じファイルが 2 か所で開く。
   */
  remember?: boolean;
}

/**
 * タブを閉じる（F-NAV-02 / `Ctrl+W`）。
 *
 * 未保存の変更があるタブは、先にそのタブを表示してから尋ねる。
 * 何を失うのかが見えない状態で「破棄しますか」と聞かれても答えられない。
 *
 * 最後の 1 枚を閉じると 0 枚になり、Welcome 画面へ戻る（`closeDocument`）。
 * プロセスは終わらない。`✕` が格納の意味になるトレイ常駐（ADR-0007）と揃えてある。
 */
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

  // そのタブのために保持しているものを解放する（N-PERF-06）。
  // エディターのモデル（Undo 履歴を含む）と、戻る / 進むの履歴が対象である。
  // 閉じたタブの分が残ると、常駐しているあいだ閉じた枚数に比例して増え続ける。
  disposeDocumentText(id);
  dropHistory(id);

  if (!wasActive) return true;

  // 右隣を表示する。右端を閉じたときだけ左隣になる（VS Code と同じ）。
  // 一覧から外した後なので、`index` は元の右隣を指している。
  const neighbor = tabsStore.tabs[index] ?? tabsStore.tabs[index - 1];
  tabsStore.activeId = null;

  if (neighbor === undefined) {
    // サテライトは空の状態を持たない（F-OPEN-06 / 決定）。
    // タブと本文だけの窓であるため、中身が無くなったら窓ごと閉じる。Welcome 画面も出さない（`app/App.svelte`）。
    if (isSatellite()) {
      void getPlatform().closeWindow();
      return true;
    }
    closeDocument();
    return true;
  }
  return activateTab(neighbor.id);
}

/**
 * 直前に閉じたタブを開き直す（`Ctrl+Shift+T`）。
 *
 * 覚えているのはパスとスクロール位置だけである。
 * 未保存の内容は閉じるときに確認したうえで破棄しているため、復元すると「破棄したはずのものが戻る」ことになる。
 */
export async function reopenClosedTab(): Promise<boolean> {
  const entry = closed.pop();
  if (entry === undefined) return false;
  // 閉じた位置へ戻す。末尾に付けると、開き直しただけで並びが変わる。
  return openPathInNewTab(entry.path, { scrollTop: entry.scrollTop, index: entry.index });
}

/**
 * パスを新しいタブで開く（argv 転送 / D&D / タブの復元 / プレビューのリンク）。
 *
 * 既に開いているファイルなら、そのタブへ切り替えるだけで開き直さない。
 * 同じファイルが 2 枚並ぶと、片方で編集して片方を保存したときにどちらが正しいのか決められなくなる。
 * 正規化されていないパス（リンクの `./x.md` など）は読み込むまで同じファイルだと判定できないため、開いた後にもう一度確かめる（`dropDuplicate`）。
 *
 * 先にタブの枠を作ってから開く。
 * 読み込みの失敗・通知・履歴からの除去は `openPath` に集約されているため（`document/open.ts`）、ここで先に読んで枠を作る形にすると、その経路を迂回することになる。
 * 開けなかった場合は枠を破棄して元のタブへ戻す。
 */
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
    // 破棄するものは無い。いまの文書はタブとして残る。
    confirm: false,
    resetScroll: scrollTop === 0,
    ...(scrollTop > 0 && { restoreScroll: scrollTop }),
    // 復元では最近開いたファイルに記録し直さない。
    // 起動しただけで一覧が前回のタブで埋まると、「最後に開いた順」の意味が失われる。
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

/**
 * 開いたファイルが既に別のタブで開いていれば、開いたばかりのタブを破棄してそちらへ切り替える。
 *
 * パスの正規化は Rust 側が行うため（`lib/path.ts`）、同じファイルかどうかは読み込んだ後の `documentStore.meta` でしか判定できない。
 * 切り替え先は読み直しになる。破棄したタブの表示を流用すると、切り替え先に退避してある未保存の本文が失われる。
 */
async function dropDuplicate(opened: Tab, landing: { anchor?: string }): Promise<boolean> {
  // 別の開く処理と重なると、`documentStore.meta` がまだこのタブの内容になっていないことがある（`tabMeta`）。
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

/**
 * ドロップされた / 転送されたファイルを順に開く（F-OPEN-08 / ADR-0004）。
 *
 * 直列に開く。並行にすると、どのタブをアクティブにするかが開く処理どうしで競合する。
 * 最後に開けたものが表示された状態になる。
 */
export async function openPathsInTabs(paths: string[]): Promise<boolean> {
  let opened = false;
  for (const path of paths) {
    // eslint-disable-next-line no-await-in-loop -- 直列に開くこと自体が目的（上記）
    if (await openPathInNewTab(path)) opened = true;
  }
  return opened;
}

/**
 * タブを並べ替える（F-NAV-02）。`toIndex` は移動後の位置（0 始まり）。
 *
 * 端は丸める。ドラッグで行き過ぎたときに、並びが大きく変わるより端で止まるほうが扱いやすい。
 * 動かなかったときは `false` を返す。ドラッグ中は 1 ピクセルごとに呼ばれるため、呼び出し側が「変わったか」を判断せずに済むようにしてある。
 */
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

/** 次 / 前のタブ（`Ctrl+Tab` / `Ctrl+Shift+Tab`）。端では折り返す。 */
export async function cycleTab(delta: 1 | -1): Promise<boolean> {
  const count = tabsStore.tabs.length;
  if (count < 2) return false;

  const current = tabsStore.tabs.findIndex((tab) => tab.id === tabsStore.activeId);
  const next = tabsStore.tabs[(current + delta + count) % count];
  return next === undefined ? false : activateTab(next.id);
}

/**
 * n 番目のタブ（`Ctrl+1`〜`Ctrl+9`）。`index` は 1 始まり。
 *
 * 9 番目より後ろには行けない。VS Code の `Ctrl+9`（最後のタブ）とは違うが、UX 仕様が「n 番目のタブ」と定めている。
 */
export async function selectTabAt(index: number): Promise<boolean> {
  const target = tabsStore.tabs[index - 1];
  return target === undefined ? false : activateTab(target.id);
}

/**
 * リネーム・移動されたファイルのタブを付け替える（ファイルツリー / ADR-0020）。
 *
 * 未保存の変更と Undo 履歴はそのまま残し、次の保存は新しいパスへ書く。
 * 表示中のタブは監視も新しいパスへ移す（前のパスの監視は Rust 側で解除される）。
 * 閉じたタブの記録（`Ctrl+Shift+T`）も付け替える。
 */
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

/** テスト用。一覧と採番を初期状態に戻す。 */
export function resetTabs(): void {
  tabsStore.tabs = [];
  tabsStore.activeId = null;
  tabsStore.loadedId = null;
  closed.length = 0;
  nextId = 1;
}

/**
 * 開けなかったタブを取り除き、表示と一致した状態へ戻す。
 *
 * 外部で削除・リネームされたファイルのタブがこれにあたる。
 * クリーンなタブは本文を保持しないため（`Tab.text`）、読み直せないタブに表示できる中身はどこにも無い。
 * 残したままアクティブにすると、表示は切り替え元のまま、タブの見出しだけが移った状態になる。
 */
async function dropUnopenable(id: number): Promise<void> {
  const index = tabsStore.tabs.findIndex((tab) => tab.id === id);
  tabsStore.tabs = tabsStore.tabs.filter((tab) => tab.id !== id);

  // 閉じるときと同じ後始末（N-PERF-06）。
  disposeDocumentText(id);
  dropHistory(id);

  // 表示中の文書のタブが残っていれば、そこへ戻すだけで表示と一致する。
  if (tabsStore.tabs.some((tab) => tab.id === tabsStore.loadedId)) {
    tabsStore.activeId = tabsStore.loadedId;
    return;
  }

  // 戻る先が無い。表示は閉じた文書のままなので（`closeTab`）、別の隣を試す。
  const neighbor = tabsStore.tabs[index] ?? tabsStore.tabs[index - 1];
  if (neighbor !== undefined) {
    await activateTab(neighbor.id);
    return;
  }

  // 開けるタブが 1 枚も残らなかった。何も開いていない状態（Welcome）へ戻す。
  tabsStore.activeId = null;
  closeDocument();
}

/**
 * 直前に閉じたタブ（`Ctrl+Shift+T`）。新しいものが末尾。
 *
 * 上限を置くのは、常駐で日をまたいで使うためである（ADR-0007）。
 * 復元できるのは直前の数枚で足り、それ以前は「最近開いたファイル」（F-OPEN-09）の担当になる。
 */
const closed: { path: string; scrollTop: number; index: number }[] = [];

const CLOSED_KEPT = 10;

/** 閉じたタブを覚える。パスを持たない無題の文書は開き直せないので覚えない。 */
function rememberClosed(tab: Tab, index: number): void {
  const path = tabMeta(tab).path;
  if (path === null) return;
  closed.push({ path, scrollTop: tab.scrollTop, index });
  if (closed.length > CLOSED_KEPT) closed.shift();
}

/** 指定の位置に入れる。位置が無ければ末尾。 */
function insertAt(tabs: Tab[], tab: Tab, index: number | undefined): Tab[] {
  if (index === undefined || index >= tabs.length) return [...tabs, tab];
  return [...tabs.slice(0, index), tab, ...tabs.slice(index)];
}

/**
 * 開く前のタブが持つメタ情報。
 *
 * 開けた時点で `adoptOpened` が本物に差し替える。
 * 枠を先に作るのは、読み込みの間もタブとして見えているようにするためである。
 */
function placeholder(path: string): StoredMeta {
  return { path, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false };
}

/**
 * 別のタブへ移る直前に、表示中の状態をそのタブへ退避する。`nextId` は移る先のタブ。
 *
 * 切り替えを始めた時点ではなく、移る先の読み込みが終わった時点で呼ばれる（`OpenerConfig.beforeSwitch`）。
 * 読み込みを待つ間の編集も退避に含めるためである。
 *
 * 本文を保持するのは、失うと戻せないものだけである（`Tab.text`）。
 */
export function stashShown(nextId: number): void {
  const shown = tabsStore.tabs.find((tab) => tab.id === tabsStore.loadedId);
  if (shown === undefined || shown.id === nextId) return;

  // `Save As` でストア側だけが新しくなっていることがある（`tabMeta`）。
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
