export type CommandId =
  | 'app.checkUpdate'
  | 'app.quit'
  | 'document.new'
  | 'document.open'
  | 'document.openPath'
  | 'document.quickOpen'
  | 'document.reload'
  | 'document.save'
  | 'document.saveAs'
  | 'document.exportHtml'
  | 'document.exportPdf'
  | 'document.toggleEol'
  | 'editor.gotoLine'
  | 'editor.formatTable'
  | 'explorer.collapseAll'
  | 'explorer.copyTree'
  | 'explorer.newFile'
  | 'explorer.newFolder'
  | 'explorer.refresh'
  | 'explorer.show'
  | 'find.open'
  | 'folder.open'
  | 'help.about'
  | 'help.license'
  | 'help.reportIssue'
  | 'help.suggestFeature'
  | 'help.thirdPartyNotices'
  | 'find.replace'
  | 'history.back'
  | 'history.forward'
  | 'outline.jump'
  | 'palette.open'
  | 'outline.show'
  | 'pane.toggleLeft'
  | 'pane.toggleRight'
  | 'preview.zoomIn'
  | 'preview.zoomOut'
  | 'preview.zoomReset'
  | 'settings.open'
  | 'tab.close'
  | 'tab.next'
  | 'tab.previous'
  | 'tab.reopen'
  | 'tab.select'
  | 'view.cycleMode'
  | 'window.moveTab'
  | 'window.moveTabToMain'
  | 'view.toggleScrollSync'
  | 'view.toggleSplit'
  | 'view.togglePreview';

export interface Command {
  id: CommandId;
  run: (target?: string) => void;
  isListed?: () => boolean;
}

const registry = new Map<CommandId, Command>();

export function registerCommands(commands: Command[]): () => void {
  for (const command of commands) registry.set(command.id, command);

  return () => {
    for (const command of commands) {
      if (registry.get(command.id) === command) registry.delete(command.id);
    }
  };
}

/**
 * 登録が無ければ何もしない。
 * `isListed` は参照しない。
 */
export function runCommand(id: CommandId, target?: string): void {
  registry.get(id)?.run(target);
}

export function hasCommand(id: CommandId): boolean {
  return registry.has(id);
}

export function isCommandListed(id: CommandId): boolean {
  const command = registry.get(id);
  if (!command) return false;
  return command.isListed?.() ?? true;
}

export function resetCommands(): void {
  registry.clear();
}
