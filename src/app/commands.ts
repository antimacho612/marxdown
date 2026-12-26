import {
  describeOpenError,
  documentStore,
  openPath,
  openViaDialog,
  reloadCurrent,
  saveAsSafely,
  saveSafely,
  toggleEol,
} from '@/features/document';
import { formatTableLazily, gotoLineLazily } from '@/features/editor';
import { exportLazily } from '@/features/export';
import { runHelpLazily } from '@/features/help';
import { canGoBack, canGoForward, goBack, goForward } from '@/features/history';
import { cycleMode, openFind, openReplace, setMode, togglePreview, toggleSplit } from '@/features/mode';
import { openJumpLazily, showOutline } from '@/features/outline';
import { openCommandPaletteLazily, openQuickOpenLazily } from '@/features/palette';
import { toggleLeftPane, toggleRightPane } from '@/features/panes';
import { zoomIn, zoomOut, zoomReset } from '@/features/preview';
import { openSettingsLazily } from '@/features/settings';
import { checkForUpdatesLazily } from '@/features/update';
import { isSatellite, viewStore } from '@/features/view';
import {
  closeTab,
  collapseAll,
  copyTreeLazily,
  createInExplorer,
  cycleTab,
  moveCurrentTabToMainLazily,
  moveCurrentTabToSatellite,
  openFolderViaDialog,
  openUntitledTab,
  reloadTree,
  reopenClosedTab,
  selectTabAt,
  showExplorer,
  tabsStore,
  treeStore,
} from '@/features/workspace';
import { registerCommands, runCommand, type Command, type CommandId } from '@/lib/commands';
import { bindKeys } from '@/lib/shortcuts';
import { getPlatform } from '@/platform';

function hasDocument(): boolean {
  return documentStore.meta !== null;
}

function hasPanes(): boolean {
  return !isSatellite();
}

function hasTree(): boolean {
  return hasPanes() && treeStore.root !== null;
}

function hasTabs(): boolean {
  return tabsStore.tabs.length > 1;
}

const COMMANDS: Command[] = [
  { id: 'document.new', run: () => void newUntitled() },

  { id: 'document.open', run: () => void openViaDialogSafely() },

  { id: 'folder.open', run: () => void openFolderSafely(), isListed: hasPanes },

  { id: 'window.moveTab', run: () => void moveCurrentTabToSatellite(), isListed: hasDocument },

  {
    id: 'window.moveTabToMain',
    run: () => void moveCurrentTabToMainLazily(),
    isListed: () => isSatellite() && hasDocument(),
  },

  {
    id: 'document.openPath',
    run: (target) => {
      if (target !== undefined) void openPath(target);
    },
  },

  { id: 'document.quickOpen', run: () => void openQuickOpenLazily() },

  { id: 'document.reload', run: () => void reloadCurrent(), isListed: hasDocument },

  { id: 'document.save', run: () => void saveSafely(), isListed: hasDocument },
  { id: 'document.saveAs', run: () => void saveAsSafely(), isListed: hasDocument },

  { id: 'document.exportHtml', run: () => void exportLazily('html'), isListed: hasDocument },
  { id: 'document.exportPdf', run: () => void exportLazily('pdf'), isListed: hasDocument },

  { id: 'document.toggleEol', run: () => toggleEol(), isListed: hasDocument },

  { id: 'history.back', run: () => void goBack(tabsStore.activeId), isListed: () => canGoBack(tabsStore.activeId) },
  {
    id: 'history.forward',
    run: () => void goForward(tabsStore.activeId),
    isListed: () => canGoForward(tabsStore.activeId),
  },

  { id: 'pane.toggleLeft', run: () => toggleLeftPane(), isListed: () => hasDocument() && hasPanes() },
  { id: 'pane.toggleRight', run: () => toggleRightPane(), isListed: () => hasDocument() && hasPanes() },
  { id: 'outline.show', run: () => void showOutline(), isListed: hasPanes },
  { id: 'explorer.show', run: () => void showExplorer(), isListed: hasPanes },
  { id: 'explorer.newFile', run: () => void createInExplorer('file'), isListed: hasTree },
  { id: 'explorer.newFolder', run: () => void createInExplorer('folder'), isListed: hasTree },
  { id: 'explorer.refresh', run: () => void reloadTree(), isListed: hasTree },
  { id: 'explorer.collapseAll', run: () => collapseAll(), isListed: hasTree },
  { id: 'explorer.copyTree', run: (target) => void copyTreeLazily(target), isListed: hasTree },

  { id: 'outline.jump', run: () => void openJumpLazily(), isListed: hasDocument },

  { id: 'view.togglePreview', run: () => void togglePreview(), isListed: hasDocument },
  { id: 'view.toggleSplit', run: () => void toggleSplit(), isListed: hasDocument },
  { id: 'view.cycleMode', run: () => void cycleMode() },

  {
    id: 'view.toggleScrollSync',
    run: () => (viewStore.scrollSync = !viewStore.scrollSync),
    isListed: () => viewStore.mode === 'split',
  },

  { id: 'find.open', run: () => void openFind(), isListed: hasDocument },
  {
    id: 'find.replace',
    run: () => void openReplace(),
    isListed: () => hasDocument() && viewStore.mode !== 'preview',
  },

  { id: 'preview.zoomIn', run: () => void zoomIn(), isListed: hasDocument },
  { id: 'preview.zoomOut', run: () => void zoomOut(), isListed: hasDocument },
  { id: 'preview.zoomReset', run: () => void zoomReset(), isListed: hasDocument },

  { id: 'settings.open', run: () => void openSettingsLazily() },

  { id: 'palette.open', run: () => void openCommandPaletteLazily() },

  {
    id: 'editor.gotoLine',
    run: () => void gotoLineLazily(),
    isListed: () => hasDocument() && viewStore.mode !== 'preview',
  },

  {
    id: 'editor.formatTable',
    run: () => void formatTableLazily(),
    isListed: () => hasDocument() && viewStore.mode !== 'preview',
  },

  { id: 'tab.close', run: () => void closeCurrentTab(), isListed: hasDocument },
  { id: 'tab.next', run: () => void cycleTab(1), isListed: hasTabs },
  { id: 'tab.previous', run: () => void cycleTab(-1), isListed: hasTabs },
  {
    id: 'tab.select',
    run: (target) => {
      if (target !== undefined) void selectTabAt(Number(target));
    },
  },
  { id: 'tab.reopen', run: () => void reopenClosedTab() },

  { id: 'app.quit', run: () => void getPlatform().quitApp() },
  { id: 'app.checkUpdate', run: () => void checkForUpdatesLazily() },

  { id: 'help.reportIssue', run: () => void runHelpLazily('reportIssue') },
  { id: 'help.suggestFeature', run: () => void runHelpLazily('suggestFeature') },
  { id: 'help.license', run: () => void runHelpLazily('license') },
  { id: 'help.thirdPartyNotices', run: () => void runHelpLazily('thirdPartyNotices') },
  { id: 'help.about', run: () => void runHelpLazily('about') },
];

interface KeyBinding {
  key: string;
  id: CommandId;
  target?: string;
}

/** Chromium 系では、いずれもページの再読み込みに割り当たっている。 */
const RELOAD_KEYS = ['F5', 'Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+F5', 'Shift+F5'];

export const KEY_BINDINGS: KeyBinding[] = [
  // NOTE: 既定動作を止めないと、WebView の「新しいウィンドウ」が動作する。
  { key: 'Ctrl+N', id: 'document.new' },
  { key: 'Ctrl+O', id: 'document.open' },
  { key: 'Ctrl+Alt+O', id: 'folder.open' },

  // NOTE: 既定動作を止めないと、WebView の「名前を付けて保存」が開く。
  { key: 'Ctrl+S', id: 'document.save' },
  { key: 'Ctrl+Shift+S', id: 'document.saveAs' },

  // NOTE: 既定動作を止めないと、WebView がページごと再読み込みし、起動時の bootstrap が再適用される。
  ...RELOAD_KEYS.map((key) => ({ key, id: 'document.reload' as const })),

  { key: 'Ctrl+,', id: 'settings.open' },

  { key: 'Ctrl+Shift+V', id: 'view.togglePreview' },

  { key: 'Ctrl+\\', id: 'view.toggleSplit' },
  { key: 'Ctrl+Shift+M', id: 'view.cycleMode' },

  { key: 'Ctrl+Shift+B', id: 'pane.toggleLeft' },
  { key: 'Ctrl+Alt+B', id: 'pane.toggleRight' },
  { key: 'Ctrl+Shift+E', id: 'explorer.show' },
  { key: 'Ctrl+Shift+U', id: 'outline.show' },
  { key: 'Ctrl+Shift+O', id: 'outline.jump' },

  { key: 'Ctrl+Shift+P', id: 'palette.open' },

  { key: 'Ctrl+P', id: 'document.quickOpen' },

  { key: 'Ctrl+G', id: 'editor.gotoLine' },

  { key: 'Alt+ArrowLeft', id: 'history.back' },
  { key: 'Alt+ArrowRight', id: 'history.forward' },

  // NOTE: 既定動作を止めないと、WebView のズームと二重に適用される。
  { key: 'Ctrl+=', id: 'preview.zoomIn' },
  { key: 'Ctrl+-', id: 'preview.zoomOut' },
  { key: 'Ctrl+0', id: 'preview.zoomReset' },

  // NOTE: `Ctrl+H` は Preview では何もしないが、WebView の既定動作を止めるために登録する。
  { key: 'Ctrl+F', id: 'find.open' },
  { key: 'Ctrl+H', id: 'find.replace' },

  { key: 'Ctrl+Q', id: 'app.quit' },

  { key: 'Ctrl+Tab', id: 'tab.next' },
  { key: 'Ctrl+Shift+Tab', id: 'tab.previous' },
  { key: 'Ctrl+W', id: 'tab.close' },
  { key: 'Ctrl+Shift+T', id: 'tab.reopen' },
  ...Array.from({ length: 9 }, (_, i) => ({ key: `Ctrl+${i + 1}`, id: 'tab.select' as const, target: String(i + 1) })),
];

export const COMMAND_IDS: CommandId[] = COMMANDS.map((command) => command.id);

/** Storybook ではグローバルキーを有効にしないため、コマンドの登録だけを分ける。 */
export function registerAppCommands(): () => void {
  return registerCommands(COMMANDS);
}

export function installCommands(): () => void {
  const unregister = registerAppCommands();
  const unbind = bindKeys(
    KEY_BINDINGS.map((binding) => ({
      key: binding.key,
      run: () => {
        runCommand(binding.id, binding.target);
      },
    })),
  );

  return () => {
    unbind();
    unregister();
  };
}

async function newUntitled(): Promise<void> {
  if (await openUntitledTab()) await setMode('edit');
}

async function closeCurrentTab(): Promise<void> {
  const id = tabsStore.activeId;
  if (id !== null) await closeTab(id);
}

async function openViaDialogSafely(): Promise<void> {
  try {
    await openViaDialog();
  } catch (e) {
    documentStore.notice = { level: 'error', message: describeOpenError(e, '') };
  }
}

async function openFolderSafely(): Promise<void> {
  try {
    await openFolderViaDialog();
  } catch (e) {
    documentStore.notice = { level: 'error', message: describeOpenError(e, '') };
  }
}
