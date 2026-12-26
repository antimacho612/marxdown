import { documentStore, getParser, recentStore, toggleTaskAtLine } from '@/features/document';
import { initPanes } from '@/features/panes';
import { applyZoom, installLinkHandler, installTaskHandler, installWheelZoom } from '@/features/preview';
import { initSettings } from '@/features/settings';
import { primePreviewTheme } from '@/features/theme';
import { initSplit, initWindowRole } from '@/features/view';
import { openPathInSatellite, watchUnsaved, workspace } from '@/features/workspace';
import { previewElement } from '@/lib/preview-element';
import { adoptT4, initTrace, mark } from '@/lib/trace';
import type { Bootstrap } from '@/platform';

import { installCommands } from '../commands';

/** NOTE: 初期フレームを遅らせるため、ここから IPC を呼ばない。`Platform` を受け取らず、同期で終える。 */
export function beforePaint(bootstrap: Bootstrap | null, keep: (stop: () => void) => void): void {
  initTrace(bootstrap?.trace ?? null);
  adoptT4();
  mark('T5', bootstrap?.document ? `${bootstrap.document.size} bytes` : 'no document');

  getParser();

  initWindowRole(bootstrap);
  applyZoom(bootstrap?.zoom ?? 1, false);
  recentStore.entries = bootstrap?.recent ?? [];
  initPanes(bootstrap);
  initSplit(bootstrap);

  // NOTE: `initSettings` が配色を同期的に適用できるよう、先に渡す。
  primePreviewTheme(bootstrap?.previewTheme ?? null);
  initSettings(bootstrap);

  // NOTE: 後回しにすると、描画中のリンク操作でブラウザ既定の遷移が発生し、アプリに戻れない（N-SEC-04）。
  installPreviewHandlers(keep);
  keep(installCommands());
  keep(watchUnsaved());
  keep(installWheelZoom());
}

function installPreviewHandlers(keep: (stop: () => void) => void): void {
  const container = previewElement();
  if (!container) return;

  keep(
    installLinkHandler(container, {
      currentPath: () => documentStore.meta?.path ?? '',
      open: (path, anchor) => void workspace.openPath(path, anchor === undefined ? {} : { anchor }),
      openInNewWindow: (path) => void openPathInSatellite(path),
    }),
  );
  keep(installTaskHandler(container, { toggle: toggleTaskAtLine }));
}
