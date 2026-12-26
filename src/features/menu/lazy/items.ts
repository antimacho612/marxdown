import { commandEntry, resolve } from '@/features/palette/lazy/catalog';
import { formatZoom, ZOOM_MAX, ZOOM_MIN } from '@/features/preview';
import { viewStore } from '@/features/view';
import { recentStore } from '@/features/workspace';
import { t } from '@/i18n';
import { isCommandListed, runCommand, type CommandId } from '@/lib/commands';
import { splitPath } from '@/lib/path';

export const MENU_RECENT_SHOWN = 6;

export interface MenuAction {
  kind: 'action';
  id: string;
  label: string;
  shortcut?: string;
  detail?: string;
  title?: string;
  run: () => void;
}

export interface MenuSubmenu {
  kind: 'submenu';
  id: string;
  label: string;
  items: MenuAction[];
  empty?: string;
}

export interface MenuStepper {
  kind: 'stepper';
  id: string;
  label: string;
  value: string;
  decrease: MenuAction;
  reset: MenuAction;
  increase: MenuAction;
  atMin: boolean;
  atMax: boolean;
}

export type MenuItem = MenuAction | MenuSubmenu | MenuStepper;

export interface MenuGroup {
  id: string;
  items: MenuItem[];
}

interface CommandEntry {
  id: string;
  command: CommandId;
}

interface SubmenuEntry {
  id: string;
  label: string;
  submenu: CommandEntry[];
}

interface RecentEntry {
  id: string;
  recent: true;
}

interface ZoomEntry {
  id: string;
  zoom: true;
}

type MenuEntry = CommandEntry | SubmenuEntry | RecentEntry | ZoomEntry;

const MENU: { id: string; entries: MenuEntry[] }[] = [
  {
    id: 'file',
    entries: [
      { id: 'open', command: 'document.open' },
      { id: 'open-folder', command: 'folder.open' },
      { id: 'new', command: 'document.new' },
      { id: 'recent', recent: true },
      { id: 'save', command: 'document.save' },
      { id: 'save-as', command: 'document.saveAs' },
      {
        id: 'export',
        label: t.menu.export,
        submenu: [
          { id: 'export-html', command: 'document.exportHtml' },
          { id: 'export-pdf', command: 'document.exportPdf' },
        ],
      },
      { id: 'move-to-new-window', command: 'window.moveTab' },
    ],
  },
  {
    id: 'history',
    entries: [
      { id: 'back', command: 'history.back' },
      { id: 'forward', command: 'history.forward' },
    ],
  },
  {
    id: 'view',
    entries: [
      { id: 'mode', command: 'view.togglePreview' },
      { id: 'split', command: 'view.toggleSplit' },
      { id: 'outline', command: 'pane.toggleRight' },
      { id: 'jump', command: 'outline.jump' },
      { id: 'zoom', zoom: true },
    ],
  },
  {
    id: 'document',
    entries: [
      { id: 'reload', command: 'document.reload' },
      { id: 'search', command: 'find.open' },
      { id: 'replace', command: 'find.replace' },
    ],
  },
  {
    id: 'app',
    entries: [
      { id: 'palette', command: 'palette.open' },
      { id: 'settings', command: 'settings.open' },
      {
        id: 'help',
        label: t.menu.help,
        submenu: [
          { id: 'report-issue', command: 'help.reportIssue' },
          { id: 'suggest-feature', command: 'help.suggestFeature' },
          { id: 'check-update', command: 'app.checkUpdate' },
          { id: 'license', command: 'help.license' },
          { id: 'third-party-notices', command: 'help.thirdPartyNotices' },
          { id: 'about', command: 'help.about' },
        ],
      },
      { id: 'quit', command: 'app.quit' },
    ],
  },
];

export function buildMenu(): MenuGroup[] {
  const groups: MenuGroup[] = [];

  for (const section of MENU) {
    const items = section.entries.flatMap((entry) => {
      const item = toItem(entry);
      return item === null ? [] : [item];
    });
    if (items.length === 0) continue;
    groups.push({ id: section.id, items });
  }

  return groups;
}

function toItem(entry: MenuEntry): MenuItem | null {
  if ('recent' in entry) return recentSubmenu(entry.id);
  if ('zoom' in entry) return zoomStepper(entry.id);
  if ('submenu' in entry) {
    const items = listed(entry.submenu);
    return items.length === 0 ? null : { kind: 'submenu', id: entry.id, label: entry.label, items };
  }
  return isCommandListed(entry.command) ? toAction(entry) : null;
}

function listed(entries: CommandEntry[]): MenuAction[] {
  return entries.filter((entry) => isCommandListed(entry.command)).map(toAction);
}

/** カタログへの載せ忘れに気づけるよう、id をそのまま表示する。 */
function toAction(entry: CommandEntry): MenuAction {
  const found = commandEntry(entry.command);
  const shown: { label: string; shortcut?: string } = found === undefined ? { label: entry.command } : resolve(found);
  const action: MenuAction = {
    kind: 'action',
    id: entry.id,
    label: shown.label,
    run: () => {
      runCommand(entry.command);
    },
  };
  return shown.shortcut === undefined ? action : { ...action, shortcut: shown.shortcut };
}

/** 下の項目の位置が変わらないよう、履歴が空でも親の行を表示する。 */
function recentSubmenu(id: string): MenuSubmenu {
  return {
    kind: 'submenu',
    id,
    label: t.menu.recent,
    empty: t.menu.noRecent,
    items: recentStore.entries.slice(0, MENU_RECENT_SHOWN).map((entry) => {
      const split = splitPath(entry.path);
      return {
        kind: 'action',
        id: entry.path,
        label: split.name,
        detail: split.dir,
        title: entry.path,
        run: () => {
          runCommand('document.openPath', entry.path);
        },
      };
    }),
  };
}

function zoomStepper(id: string): MenuStepper | null {
  const [decrease, reset, increase] = listed([
    { id: 'zoom-out', command: 'preview.zoomOut' },
    { id: 'zoom-reset', command: 'preview.zoomReset' },
    { id: 'zoom-in', command: 'preview.zoomIn' },
  ]);
  if (decrease === undefined || reset === undefined || increase === undefined) return null;

  const zoom = viewStore.zoom;
  return {
    kind: 'stepper',
    id,
    label: t.menu.zoom,
    value: formatZoom(zoom),
    decrease,
    reset,
    increase,
    atMin: zoom <= ZOOM_MIN,
    atMax: zoom >= ZOOM_MAX,
  };
}
