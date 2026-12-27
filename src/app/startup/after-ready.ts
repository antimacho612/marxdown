import { preloadEditor } from '@/features/editor';
import { installEntryWatch } from '@/features/explorer';
import { mountInitialEditor } from '@/features/mode';
import { installSettingsWatch } from '@/features/settings';
import { previewTheme } from '@/features/theme';
import { installUpdateNotice } from '@/features/update';
import { viewStore } from '@/features/view';
import {
  installFileWatch,
  receiveTabLazily,
  restoreSession,
  saveThenCloseWindow,
  saveThenQuit,
  watchSession,
  workspace,
} from '@/features/workspace';
import { runCommand } from '@/lib/commands';
import { requestIdle } from '@/lib/idle';
import type { Bootstrap, OpenRequest, Platform } from '@/platform';

import { watchExcluded, watchHighlightChanges, watchRenderSettings } from '../watch-settings.svelte';
import { installWindowState, reportSnapLayoutsTarget } from '../window';
import { installDrop } from './drop';

/** 最初の文書が表示された後に、残りのタブを開き、Rust 側の通知を購読する。 */
export function afterReady(platform: Platform, bootstrap: Bootstrap | null, keep: (stop: () => void) => void): void {
  const { lifecycle, windows } = platform;

  // 起動時のタブと並行に開くと、後から届いたファイルが表示されないことがあるため、開き終えてから購読する。
  // それまでに届いた要求は Rust 側に溜まり、購読したときに渡される。
  void openRemainingTabs(bootstrap).finally(() => {
    keep(lifecycle.onOpenRequest((request) => void openRequested(lifecycle, request)));
    keep(windows.onTabArrive((arrival) => void receiveTabLazily(arrival)));
  });

  // NOTE: Rust 側でダイアログを出すと、履歴や通知の処理を通らない。
  keep(lifecycle.onTrayOpen(() => runCommand('document.open')));
  keep(lifecycle.onTrayResume((requestId) => reportResumed(lifecycle, requestId)));
  // 本文を持つのはフロントだけなので、Rust 側の終了処理から依頼を受けて保存する（ADR-0005）。
  keep(lifecycle.onSaveAndQuit(() => void saveThenQuit()));
  keep(lifecycle.onSaveAndClose(() => void saveThenCloseWindow()));

  keep(installUpdateNotice());
  keep(installDrop(platform));
  keep(installFileWatch());
  keep(installEntryWatch());
  keep(installSettingsWatch());
  keep(installWindowState());
  keep(watchRenderSettings());
  keep(watchHighlightChanges());
  keep(watchExcluded());
  // 復元の途中の状態を保存しないよう、復元の後に購読する。
  keep(watchSession());

  // NOTE: 矩形の測定は強制同期レイアウト（32〜35ms）を発生させ、シェルとパースの並行処理を妨げるため、`ready()` の後に行う。
  reportSnapLayoutsTarget();

  if (viewStore.mode === 'preview') requestIdle(() => void preloadEditor());
  else void mountInitialEditor();

  void previewTheme.watch();

  if (bootstrap?.benchInput === true) void runBench();
}

async function openRemainingTabs(bootstrap: Bootstrap | null): Promise<void> {
  if (!bootstrap) return;

  if (bootstrap.session.length > 1) {
    restoreSession(bootstrap.session, bootstrap.sessionActive);
    return;
  }
  if (bootstrap.pendingPaths.length > 0) await workspace.openPaths(bootstrap.pendingPaths);
}

async function openRequested(lifecycle: Platform['lifecycle'], { requestId, paths }: OpenRequest): Promise<void> {
  const [path] = paths;
  if (path === undefined) return;

  const startedAt = performance.now();
  if (!(await workspace.openPaths(paths))) return;

  const fromEvent = performance.now() - startedAt;
  await lifecycle.warmDone(requestId, path, `fromEvent=${fromEvent.toFixed(1)}ms paths=${paths.length}`);
}

function reportResumed(lifecycle: Platform['lifecycle'], requestId: number): void {
  const seen = performance.now();
  requestAnimationFrame(() => {
    const fromEvent = performance.now() - seen;
    void lifecycle.warmDone(requestId, '', `fromEvent=${fromEvent.toFixed(1)}ms`, 'tray-resume');
  });
}

async function runBench(): Promise<void> {
  const { runInputBench } = await import('@/features/bench/input');
  await runInputBench();
}
