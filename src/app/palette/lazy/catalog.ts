import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { isCommandListed, shortcutOf, type CommandId } from '@/lib/commands';

/** 対象を引数で受け取るコマンドは、単独では選べないため載せない。 */
export type ListedId = Exclude<CommandId, 'document.openPath' | 'tab.select'>;

export interface CommandEntry {
  label: string | (() => string);
  keywords: string;
}

export interface ResolvedCommand {
  id: ListedId;
  label: string;
  keywords: string;
  shortcut?: string;
}

export const COMMAND_CATALOG: Record<ListedId, CommandEntry> = {
  'document.new': { label: t.menu.new, keywords: 'new file document create' },
  'document.open': { label: t.menu.open, keywords: 'open file document' },
  'folder.open': { label: t.menu.openFolder, keywords: 'open folder directory workspace' },
  'document.quickOpen': { label: t.menu.quickOpen, keywords: 'quick open file goto' },
  'document.reload': { label: t.menu.reload, keywords: 'reload revert file' },
  'document.save': { label: t.menu.save, keywords: 'save file write' },
  'document.saveAs': { label: t.menu.saveAs, keywords: 'save as file write' },
  'document.exportHtml': { label: t.menu.exportHtml, keywords: 'export html save write' },
  'document.exportPdf': { label: t.menu.exportPdf, keywords: 'export pdf print save write' },
  'document.toggleEol': { label: t.menu.toggleEol, keywords: 'toggle eol line ending newline crlf lf' },

  'window.moveTab': { label: t.menu.moveToNewWindow, keywords: 'move tab window satellite detach' },
  'window.moveTabToMain': { label: t.menu.moveToMainWindow, keywords: 'move tab main window satellite attach' },

  'tab.close': { label: t.tab.closeCurrent, keywords: 'close tab' },
  'tab.next': { label: t.tab.next, keywords: 'next tab' },
  'tab.previous': { label: t.tab.previous, keywords: 'previous prev tab' },
  'tab.reopen': { label: t.tab.reopen, keywords: 'reopen restore closed tab' },

  'history.back': { label: t.history.back, keywords: 'back history navigate' },
  'history.forward': { label: t.history.forward, keywords: 'forward history navigate' },

  'pane.toggleLeft': {
    label: () => (viewStore.panes.left.open ? t.pane.hideExplorer : t.pane.showExplorer),
    keywords: 'toggle left pane sidebar explorer',
  },
  'pane.toggleRight': {
    label: () => (viewStore.panes.right.open ? t.pane.hideOutline : t.pane.showOutline),
    keywords: 'toggle right pane sidebar outline',
  },
  'explorer.show': { label: t.menu.showExplorer, keywords: 'explorer show file tree sidebar' },
  'explorer.newFile': { label: t.menu.explorerNewFile, keywords: 'explorer new file create add' },
  'explorer.newFolder': { label: t.menu.explorerNewFolder, keywords: 'explorer new folder directory create add' },
  'explorer.refresh': { label: t.menu.explorerRefresh, keywords: 'explorer refresh reload file tree' },
  'explorer.collapseAll': { label: t.menu.explorerCollapseAll, keywords: 'explorer collapse all folders tree' },
  'explorer.copyTree': { label: t.menu.explorerCopyTree, keywords: 'explorer copy tree directory structure ascii' },
  'outline.show': { label: t.menu.showOutline, keywords: 'outline show heading sidebar' },
  'outline.jump': { label: t.outline.jump, keywords: 'outline jump goto heading symbol' },

  'view.togglePreview': {
    label: () => (viewStore.mode === 'preview' ? t.menu.toEdit : t.menu.toPreview),
    keywords: 'toggle preview edit view mode',
  },
  'view.toggleSplit': {
    label: () => (viewStore.mode === 'split' ? t.menu.fromSplit : t.menu.toSplit),
    keywords: 'toggle split view mode',
  },
  'view.cycleMode': { label: t.menu.cycleMode, keywords: 'cycle view mode' },
  'view.toggleScrollSync': { label: t.menu.toggleScrollSync, keywords: 'toggle scroll sync' },

  'editor.gotoLine': { label: t.menu.gotoLine, keywords: 'goto line number' },
  'editor.formatTable': { label: t.menu.formatTable, keywords: 'format table' },

  'find.open': { label: () => (viewStore.mode === 'preview' ? t.menu.search : t.menu.find), keywords: 'find search' },
  'find.replace': { label: t.menu.replace, keywords: 'replace find search' },

  'changes.next': { label: t.changes.next, keywords: 'next change highlight diff' },
  'changes.previous': { label: t.changes.previous, keywords: 'previous prev change highlight diff' },
  'changes.clear': { label: t.changes.clear, keywords: 'clear dismiss change highlight marks diff' },

  'preview.zoomIn': { label: t.menu.zoomIn, keywords: 'zoom in preview' },
  'preview.zoomOut': { label: t.menu.zoomOut, keywords: 'zoom out preview' },
  'preview.zoomReset': { label: t.menu.zoomReset, keywords: 'zoom reset preview' },

  'palette.open': { label: t.palette.title, keywords: 'command palette' },
  'settings.open': { label: t.menu.settings, keywords: 'settings preferences config option' },
  'app.checkUpdate': { label: t.menu.checkUpdate, keywords: 'update upgrade version release' },
  'help.reportIssue': { label: t.menu.reportIssue, keywords: 'report bug issue feedback help' },
  'help.suggestFeature': { label: t.menu.suggestFeature, keywords: 'suggest feature request idea feedback help' },
  'help.license': { label: t.menu.license, keywords: 'license help' },
  'help.thirdPartyNotices': { label: t.menu.thirdPartyNotices, keywords: 'third party license notices help' },
  'help.about': { label: t.menu.about, keywords: 'about version copyright help' },
  'app.quit': { label: t.menu.quit, keywords: 'quit exit close app' },
};

export function listedCommands(): ResolvedCommand[] {
  return (Object.keys(COMMAND_CATALOG) as ListedId[])
    .filter((id) => isCommandListed(id))
    .map((id) => resolveCommand(id));
}

export function resolveCommand(id: ListedId): ResolvedCommand {
  const { label, keywords } = COMMAND_CATALOG[id];
  const shortcut = shortcutOf(id);
  return {
    id,
    label: typeof label === 'function' ? label() : label,
    keywords,
    ...(shortcut !== undefined && { shortcut }),
  };
}
