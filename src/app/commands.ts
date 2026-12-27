import { formatTableLazily, gotoLineLazily } from '@/features/editor';
import {
  collapseAll,
  copyTreeLazily,
  createInExplorer,
  openFolderViaDialog,
  reloadTree,
  showExplorer,
  treeStore,
} from '@/features/explorer';
import { exportLazily } from '@/features/export';
import { runHelpLazily } from '@/features/help';
import { cycleMode, find, setMode, togglePreview, toggleSplit } from '@/features/mode';
import { openJumpLazily, showOutline } from '@/features/outline';
import { openPaletteLazily, openQuickOpenLazily } from '@/features/palette';
import { toggleLeftPane, toggleRightPane } from '@/features/panes';
import { zoomIn, zoomOut, zoomReset } from '@/features/preview';
import { openSettingsLazily } from '@/features/settings';
import { checkForUpdatesLazily } from '@/features/update';
import { isSatellite, viewStore } from '@/features/view';
import {
  changeTracker,
  moveCurrentTabToMainLazily,
  moveCurrentTabToSatellite,
  reloadCurrent,
  saveAsSafely,
  saveSafely,
  shown,
  workspace,
} from '@/features/workspace';
import { describeOpenError } from '@/i18n/describe-error';
import { commandKeys, registerCommands, runCommand, type Command } from '@/lib/commands';
import { noticeStore } from '@/lib/notices.svelte';
import { bindKeys } from '@/lib/shortcuts';
import { getPlatform } from '@/platform';

function hasDocument(): boolean {
  return shown.session.meta !== null;
}

function hasVisibleChanges(): boolean {
  return shown.session.changes !== null && viewStore.mode !== 'edit';
}

function hasPanes(): boolean {
  return !isSatellite();
}

function hasTree(): boolean {
  return hasPanes() && treeStore.root !== null;
}

function hasTabs(): boolean {
  return workspace.tabs.length > 1;
}

const COMMANDS = {
  // NOTE: 既定動作を止めないと、WebView の「新しいウィンドウ」が動作する。
  'document.new': { keys: ['Ctrl+N'], run: () => void newUntitled() },

  'document.open': { keys: ['Ctrl+O'], run: () => void openViaDialogSafely() },

  'folder.open': { keys: ['Ctrl+Alt+O'], run: () => void openFolderSafely(), isListed: hasPanes },

  'window.moveTab': { run: () => void moveCurrentTabToSatellite(), isListed: hasDocument },

  'window.moveTabToMain': {
    run: () => void moveCurrentTabToMainLazily(),
    isListed: () => isSatellite() && hasDocument(),
  },

  'document.openPath': {
    run: (target) => {
      if (target !== undefined) void workspace.openHere(target);
    },
  },

  'document.quickOpen': { keys: ['Ctrl+P'], run: () => void openQuickOpenLazily() },

  // NOTE: 既定動作を止めないと、WebView がページごと再読み込みし、起動時の bootstrap が再適用される。
  'document.reload': {
    keys: ['F5', 'Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+F5', 'Shift+F5'],
    run: () => void reloadCurrent(),
    isListed: hasDocument,
  },

  // NOTE: 既定動作を止めないと、WebView の「名前を付けて保存」が開く。
  'document.save': { keys: ['Ctrl+S'], run: () => void saveSafely(), isListed: hasDocument },
  'document.saveAs': { keys: ['Ctrl+Shift+S'], run: () => void saveAsSafely(), isListed: hasDocument },

  'document.exportHtml': { run: () => void exportLazily('html'), isListed: hasDocument },
  'document.exportPdf': { run: () => void exportLazily('pdf'), isListed: hasDocument },

  'document.toggleEol': { run: () => shown.session.toggleEol(), isListed: hasDocument },

  'history.back': {
    keys: ['Alt+ArrowLeft'],
    run: () => void workspace.goBack(),
    isListed: () => workspace.active?.history.canGoBack === true,
  },
  'history.forward': {
    keys: ['Alt+ArrowRight'],
    run: () => void workspace.goForward(),
    isListed: () => workspace.active?.history.canGoForward === true,
  },

  'pane.toggleLeft': {
    keys: ['Ctrl+Shift+B'],
    run: () => toggleLeftPane(),
    isListed: () => hasDocument() && hasPanes(),
  },
  'pane.toggleRight': {
    keys: ['Ctrl+Alt+B'],
    run: () => toggleRightPane(),
    isListed: () => hasDocument() && hasPanes(),
  },
  'outline.show': { keys: ['Ctrl+Shift+U'], run: () => void showOutline(), isListed: hasPanes },
  'explorer.show': { keys: ['Ctrl+Shift+E'], run: () => void showExplorer(), isListed: hasPanes },
  'explorer.newFile': { run: () => void createInExplorer('file'), isListed: hasTree },
  'explorer.newFolder': { run: () => void createInExplorer('folder'), isListed: hasTree },
  'explorer.refresh': { run: () => void reloadTree(), isListed: hasTree },
  'explorer.collapseAll': { run: () => collapseAll(), isListed: hasTree },
  'explorer.copyTree': { run: (target) => void copyTreeLazily(target), isListed: hasTree },

  'outline.jump': { keys: ['Ctrl+Shift+O'], run: () => void openJumpLazily(), isListed: hasDocument },

  'view.togglePreview': { keys: ['Ctrl+Shift+V'], run: () => void togglePreview(), isListed: hasDocument },
  'view.toggleSplit': { keys: ['Ctrl+\\'], run: () => void toggleSplit(), isListed: hasDocument },
  'view.cycleMode': { keys: ['Ctrl+Shift+M'], run: () => void cycleMode() },

  'view.toggleScrollSync': {
    run: () => (viewStore.scrollSync = !viewStore.scrollSync),
    isListed: () => viewStore.mode === 'split',
  },

  'find.open': { keys: ['Ctrl+F'], run: () => void find.open(), isListed: hasDocument },
  // NOTE: `Ctrl+H` は Preview では何もしないが、WebView の既定動作を止めるために登録する。
  'find.replace': {
    keys: ['Ctrl+H'],
    run: () => void find.openReplace(),
    isListed: () => hasDocument() && viewStore.mode !== 'preview',
  },

  'changes.next': { keys: ['Alt+F5'], run: () => changeTracker.jump(1), isListed: hasVisibleChanges },
  'changes.previous': { keys: ['Shift+Alt+F5'], run: () => changeTracker.jump(-1), isListed: hasVisibleChanges },
  'changes.clear': { run: () => changeTracker.clear(), isListed: () => shown.session.changes !== null },

  // NOTE: 既定動作を止めないと、WebView のズームと二重に適用される。
  'preview.zoomIn': { keys: ['Ctrl+='], run: () => void zoomIn(), isListed: hasDocument },
  'preview.zoomOut': { keys: ['Ctrl+-'], run: () => void zoomOut(), isListed: hasDocument },
  'preview.zoomReset': { keys: ['Ctrl+0'], run: () => void zoomReset(), isListed: hasDocument },

  'settings.open': { keys: ['Ctrl+,'], run: () => void openSettingsLazily() },

  'palette.open': { keys: ['Ctrl+Shift+P'], run: () => void openCommandPaletteLazily() },

  'editor.gotoLine': {
    keys: ['Ctrl+G'],
    run: () => void gotoLineLazily(),
    isListed: () => hasDocument() && viewStore.mode !== 'preview',
  },

  'editor.formatTable': {
    editorKey: 'Shift+Alt+F',
    run: () => void formatTableLazily(),
    isListed: () => hasDocument() && viewStore.mode !== 'preview',
  },

  'tab.close': { keys: ['Ctrl+W'], run: () => void closeCurrentTab(), isListed: hasDocument },
  'tab.next': { keys: ['Ctrl+Tab'], run: () => void workspace.cycle(1), isListed: hasTabs },
  'tab.previous': { keys: ['Ctrl+Shift+Tab'], run: () => void workspace.cycle(-1), isListed: hasTabs },
  'tab.select': {
    keys: Array.from({ length: 9 }, (_, i) => ({ key: `Ctrl+${i + 1}`, target: String(i + 1) })),
    run: (target) => {
      if (target !== undefined) void workspace.selectAt(Number(target));
    },
  },
  'tab.reopen': { keys: ['Ctrl+Shift+T'], run: () => void workspace.reopenClosed() },

  'app.quit': { keys: ['Ctrl+Q'], run: () => void getPlatform().lifecycle.quitApp() },
  'app.checkUpdate': { run: () => void checkForUpdatesLazily() },

  'help.reportIssue': { run: () => void runHelpLazily('reportIssue') },
  'help.suggestFeature': { run: () => void runHelpLazily('suggestFeature') },
  'help.license': { run: () => void runHelpLazily('license') },
  'help.thirdPartyNotices': { run: () => void runHelpLazily('thirdPartyNotices') },
  'help.about': { run: () => void runHelpLazily('about') },
} satisfies Record<string, Command>;

type AppCommands = typeof COMMANDS;

declare module '@/lib/commands' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface CommandTable extends AppCommands {}
}

/** Storybook ではグローバルキーを有効にしないため、コマンドの登録だけを分ける。 */
export function registerAppCommands(): () => void {
  return registerCommands(COMMANDS);
}

export function installCommands(): () => void {
  const unregister = registerAppCommands();
  const unbind = bindKeys(
    commandKeys().map(({ id, key, target }) => ({
      key,
      run: () => {
        runCommand(id, target);
      },
    })),
  );

  return () => {
    unbind();
    unregister();
  };
}

async function newUntitled(): Promise<void> {
  if (await workspace.openUntitled()) await setMode('edit');
}

async function closeCurrentTab(): Promise<void> {
  const id = workspace.activeId;
  if (id !== null) await workspace.close(id);
}

async function openViaDialogSafely(): Promise<void> {
  try {
    await workspace.openViaDialog();
  } catch (e) {
    noticeStore.current = { level: 'error', message: describeOpenError(e, '') };
  }
}

async function openFolderSafely(): Promise<void> {
  try {
    await openFolderViaDialog();
  } catch (e) {
    noticeStore.current = { level: 'error', message: describeOpenError(e, '') };
  }
}

async function openCommandPaletteLazily(): Promise<void> {
  await openPaletteLazily(async () => {
    const { openCommandPalette } = await import('./palette/lazy/command-palette');
    return openCommandPalette;
  });
}
