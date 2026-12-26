/**
 * 起動の順序は ADR-0010 による。
 * NOTE: 本文を描く前に見た目を確定させ、IPC を伴う処理は `ready()` の後に置く。
 */
import {
  configureOpener,
  describeOpenError,
  documentStore,
  externalOpenActions,
  installFileWatch,
  isOpened,
  openDocument,
  openPath,
  previewScrollTop,
  toggleTaskAtLine,
  type StoredPayload,
} from '@/features/document';
import { mountEditorLazily, preloadEditor, setSplitSyncLazily } from '@/features/editor';
import { configureHistory } from '@/features/history';
import { decideInitialMode, initMode } from '@/features/mode';
import { initPanes, openLeftPane } from '@/features/panes';
import { applyZoom, installLinkHandler, installTaskHandler, installWheelZoom } from '@/features/preview';
import {
  enabledSyntax,
  initSettings,
  installSettingsWatch,
  reportSettingsProblem,
  settingsStore,
} from '@/features/settings';
import { awaitPreviewTheme, enableThemeNotices, installPreviewThemeWatch, primePreviewTheme } from '@/features/theme';
import { installUpdateNotice } from '@/features/update';
import { initSplit, initWindowRole, isSatellite, viewStore } from '@/features/view';
import {
  installEntryWatch,
  openPathInNewTab,
  openPathInSatellite,
  openPathsInTabs,
  receiveTabLazily,
  recentStore,
  restoreSession,
  saveThenCloseWindow,
  saveThenQuit,
  setTreeRoot,
  takeTabTransfer,
  treeDropHandler,
  watchSession,
  watchUnsaved,
  workspaceOpenerHooks,
  type TabTransfer,
} from '@/features/workspace';
import { t } from '@/i18n';
import { runCommand } from '@/lib/commands';
import { requestIdle } from '@/lib/idle';
import { adoptT4, drain, initTrace, isTracing, mark } from '@/lib/trace';
import { createParser } from '@/markdown/parser';
import { getPlatform, type Bootstrap, type DocumentPayload } from '@/platform';

import { installCommands } from './commands';
import { installSoftBreakRerender } from './watch-render-settings.svelte';
import { installWindowState, reportSnapLayoutsTarget } from './window';

const PREVIEW_SELECTOR = '#mx-preview';

export function readBootstrap(): Bootstrap | null {
  return getPlatform().getBootstrap();
}

export async function startup(renderShell: () => void): Promise<void> {
  const platform = getPlatform();

  const bootstrap = readBootstrap();
  initTrace(bootstrap?.trace ?? null);
  adoptT4();
  mark('T5', bootstrap?.document ? `${bootstrap.document.size} bytes` : 'no document');

  initWindowRole(bootstrap);

  applyZoom(bootstrap?.zoom ?? 1, false);
  recentStore.entries = bootstrap?.recent ?? [];

  if (bootstrap?.workspaceRoot) void setTreeRoot(bootstrap.workspaceRoot);

  initPanes(bootstrap);
  initSplit(bootstrap);

  // NOTE: `initSettings` が配色を同期的に適用できるよう、先に渡す。
  primePreviewTheme(bootstrap?.previewTheme ?? null);

  initSettings(bootstrap);

  // 依存を workspace → document の 1 方向に保つため、注入で繋ぐ。
  configureOpener({
    parser: createParser(),
    softBreak: () => settingsStore.values['preview.softBreak'],
    syntax: () => enabledSyntax(settingsStore.values),
    frontMatter: () => settingsStore.values['preview.frontMatter'],
    marpThemes: () => settingsStore.values['marp.themes'],
    ...workspaceOpenerHooks(),
  });

  // 戻る・進むによる移動は、履歴にも最近開いたファイルにも記録しない。
  configureHistory({
    scrollTop: previewScrollTop,
    reopen: async (path, scrollTop) =>
      isOpened(await openPath(path, { resetScroll: false, restoreScroll: scrollTop, history: false, remember: false })),
  });

  // NOTE: 後回しにすると、描画中のリンク操作でブラウザ既定の遷移が発生し、アプリに戻れない（N-SEC-04）。
  installLinks();
  installCommands();
  watchUnsaved();

  installWheelZoom();

  let shellRendered = false;
  const renderShellOnce = () => {
    if (shellRendered) return;
    shellRendered = true;
    renderShell();
  };

  const transferred = await resolveTransfer(bootstrap);
  const initial: StoredPayload | null = transferred
    ? { ...transferred.meta, content: transferred.text }
    : await resolveInitialDocument(bootstrap);

  await awaitPreviewTheme();

  initMode(decideInitialMode(bootstrap, initial));

  if (initial) {
    await openDocument(initial, {
      trace: true,
      betweenParseAndPaint: renderShellOnce,
      ...(transferred && {
        restoreScroll: transferred.scrollTop,
        remember: false,
        unsaved: { textDirty: transferred.dirty, eolOverride: transferred.eolOverride },
      }),
    });
  } else {
    renderShellOnce();
  }

  // NOTE: `openDocument` は描画に成功すると通知を閉じるため、その後に出す。
  reportStartupProblems(bootstrap);

  enableThemeNotices();

  if (isTracing()) await platform.reportTrace(drain());
  await platform.ready();

  // 起動時のタブと並行に開くと、後から届いたファイルが表示されないことがあるため、開き終えてから購読する。
  // それまでに届いた要求は Rust 側に溜まり、購読したときに渡される。
  void openRemainingTabs(bootstrap).finally(() => {
    installOpenRequestHandler();
    platform.onTabArrive((arrival) => void receiveTabLazily(arrival));
  });
  installTrayOpen();
  installSaveAndQuit();
  installUpdateNotice();
  installTrayResume();
  installDragAndDrop();
  installFileWatch();
  installEntryWatch();
  installSettingsWatch();
  installWindowState();
  installSoftBreakRerender();
  // 復元の途中の状態を保存しないよう、復元の後に購読する。
  watchSession();

  // NOTE: 矩形の測定は強制同期レイアウト（32〜35ms）を発生させ、シェルとパースの並行処理を妨げるため、`ready()` の後に行う。
  reportSnapLayoutsTarget();

  installInitialEditor();

  void installPreviewThemeWatch();

  if (bootstrap?.benchInput === true) {
    void import('@/features/bench/input').then(async ({ runInputBench }) => {
      await runInputBench();
      return null;
    });
  }
}

async function openRemainingTabs(bootstrap: Bootstrap | null): Promise<void> {
  if (!bootstrap) return;

  if (bootstrap.session.length > 1) {
    restoreSession(bootstrap.session, bootstrap.sessionActive);
    return;
  }
  if (bootstrap.pendingPaths.length > 0) await openPathsInTabs(bootstrap.pendingPaths);
}

function installInitialEditor(): void {
  if (viewStore.mode !== 'preview') {
    // NOTE: `setMode` を通らない経路のため、ここで同期を開始する。
    const split = viewStore.mode === 'split';
    void mountEditorLazily().then(() => (split ? setSplitSyncLazily(true) : undefined));
    return;
  }
  requestIdle(() => void preloadEditor());
}

function installLinks(): void {
  const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
  if (!container) return;

  installLinkHandler(container, {
    currentPath: () => documentStore.meta?.path ?? '',
    open: (path, anchor) => void openPathInNewTab(path, anchor === undefined ? {} : { anchor }),
    openInNewWindow: (path) => void openPathInSatellite(path),
    notify: (notice) => {
      documentStore.notice = notice;
    },
  });

  installTaskHandler(container, { toggle: toggleTaskAtLine });
}

async function resolveTransfer(bootstrap: Bootstrap | null): Promise<TabTransfer | null> {
  const id = bootstrap?.transfer ?? null;
  return id === null ? null : takeTabTransfer(id);
}

async function resolveInitialDocument(bootstrap: Bootstrap | null): Promise<DocumentPayload | null> {
  const doc = bootstrap?.document ?? null;

  if (doc?.content !== null && doc?.content !== undefined) {
    return { ...doc, content: doc.content };
  }

  if (doc) {
    try {
      return await getPlatform().readDocument(doc.path);
    } catch (e) {
      documentStore.notice = { level: 'error', message: describeOpenError(e, doc.path) };
      return null;
    }
  }

  return null;
}

function reportStartupProblems(bootstrap: Bootstrap | null): void {
  // NOTE: 通知は後から出したものが前のものを上書きするため、重要度の低い順に出す。
  reportSettingsProblem(bootstrap?.settingsError ?? null);

  if (bootstrap?.documentError) {
    const e = bootstrap.documentError;
    documentStore.notice = {
      level: 'error',
      message: describeOpenError(e, e.path),
      ...(e.kind === 'binary' && { actions: externalOpenActions(e.path) }),
    };
  }
  if (bootstrap && bootstrap.unknownArgs.length > 0) {
    documentStore.notice = {
      level: 'warning',
      message: t.error.unknownArgs(bootstrap.unknownArgs),
    };
  }
}

/** NOTE: Rust 側でダイアログを出すと、履歴や通知の処理を通らない。 */
function installTrayOpen(): void {
  getPlatform().onTrayOpen(() => {
    runCommand('document.open');
  });
}

/** 本文を持つのはフロントだけなので、Rust 側の終了処理から依頼を受けて保存する（ADR-0005）。 */
function installSaveAndQuit(): void {
  const platform = getPlatform();

  platform.onSaveAndQuit(() => {
    void saveThenQuit();
  });

  platform.onSaveAndClose(() => {
    void saveThenCloseWindow();
  });
}

function installTrayResume(): void {
  const platform = getPlatform();

  platform.onTrayResume((requestId) => {
    const seen = performance.now();
    requestAnimationFrame(() => {
      const fromEvent = performance.now() - seen;
      void platform.warmDone(requestId, '', `fromEvent=${fromEvent.toFixed(1)}ms`, 'tray-resume');
    });
  });
}

function installOpenRequestHandler(): void {
  const platform = getPlatform();

  platform.onOpenRequest((req) => {
    const path = req.paths[0];
    if (path === undefined) return;

    const warmStart = performance.now();
    void openPathsInTabs(req.paths).then(async (opened) => {
      if (!opened) return opened;

      const fromEvent = performance.now() - warmStart;
      await platform.warmDone(req.requestId, path, `fromEvent=${fromEvent.toFixed(1)}ms paths=${req.paths.length}`);
      return opened;
    });
  });
}

/** NOTE: ドラッグ中は `over` が毎フレーム発火するため、Svelte を通さない。 */
function installDragAndDrop(): void {
  const root = document.documentElement;

  getPlatform().onDragDrop((event) => {
    const tree = treeDropHandler();
    if (event.type === 'over') {
      if (tree?.over(event.x, event.y) === true) delete root.dataset['mxDragover'];
      else root.dataset['mxDragover'] = 'true';
      return;
    }

    delete root.dataset['mxDragover'];
    if (event.type !== 'drop') {
      tree?.leave();
      return;
    }
    if (tree?.drop(event.paths, event.x, event.y) === true) return;

    void openDropped(event.paths);
  });

  getPlatform().onTabDragOver((over) => {
    if (over) root.dataset['mxDragover'] = 'true';
    else delete root.dataset['mxDragover'];
  });
}

/** フォルダかファイルかはフロントから判別できないため、フォルダとして許可を求め、断られたものをファイルとして扱う。 */
async function openDropped(paths: readonly string[]): Promise<void> {
  const platform = getPlatform();
  const files: string[] = [];
  for (const path of paths) {
    if (isSatellite()) {
      files.push(path);
      continue;
    }
    try {
      // eslint-disable-next-line no-await-in-loop -- 基点は 1 つしか持てず、後に落としたフォルダが勝つ順序を保つ
      const folder = await platform.openDroppedFolder(path);
      // eslint-disable-next-line no-await-in-loop -- 同上
      await setTreeRoot(folder);
      openLeftPane();
    } catch {
      files.push(path);
    }
  }
  if (files.length > 0) await openPathsInTabs(files);
}
