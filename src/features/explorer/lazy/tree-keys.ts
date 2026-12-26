import { comboOf } from '@/lib/shortcuts';

import { copyPaths, paste, revealEntry, setClipboard, startRename, trashTargets } from './actions';
import { selection, selectOnly, targetsFor } from './selection.svelte';

function menuAt(item: HTMLElement, path: string): void {
  const box = item.getBoundingClientRect();
  selection.menu = { path, x: box.left + 16, y: box.bottom };
}

function siblingsOf(item: HTMLElement): string[] {
  const list = item.closest('ul');
  if (list === null) return [];
  return [...list.children]
    .map((child) => child.querySelector<HTMLElement>(':scope > .mx-tree__item')?.dataset['mxPath'])
    .filter((path): path is string => path !== undefined);
}

function nextByLetter(letter: string, from: string): string | null {
  const items = [...document.querySelectorAll<HTMLElement>('.mx-tree__item[data-mx-path]')];
  const start = items.findIndex((item) => item.dataset['mxPath'] === from);
  const lower = letter.toLowerCase();
  for (let step = 1; step <= items.length; step += 1) {
    const item = items[(start + step) % items.length];
    const name = item?.querySelector('.mx-tree__name')?.textContent ?? '';
    if (name.toLowerCase().startsWith(lower)) return item?.dataset['mxPath'] ?? null;
  }
  return null;
}

export function handleTreeKey(
  event: KeyboardEvent,
  item: HTMLElement,
  path: string,
  moveFocus: (path: string) => void,
): boolean {
  switch (comboOf(event)) {
    case 'F2': {
      startRename(path);
      return true;
    }
    case 'Delete': {
      void trashTargets(targetsFor(path));
      return true;
    }
    case 'Ctrl+C': {
      setClipboard(targetsFor(path), 'copy');
      return true;
    }
    case 'Ctrl+X': {
      setClipboard(targetsFor(path), 'cut');
      return true;
    }
    case 'Ctrl+V': {
      void paste(path);
      return true;
    }
    case 'Shift+Alt+C': {
      void copyPaths(targetsFor(path), false);
      return true;
    }
    case 'Ctrl+Shift+Alt+C': {
      void copyPaths(targetsFor(path), true);
      return true;
    }
    case 'Shift+Alt+R': {
      void revealEntry(path);
      return true;
    }
    case 'Ctrl+A': {
      selection.selected = siblingsOf(item);
      return true;
    }
    case 'Shift+F10':
    case 'ContextMenu': {
      menuAt(item, path);
      return true;
    }
    case 'Escape': {
      if (selection.clipboard?.mode === 'cut') {
        selection.clipboard = null;
        return true;
      }
      if (selection.selected.length > 1) {
        selectOnly(path);
        return true;
      }
      return false;
    }
    default: {
      break;
    }
  }

  if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey) return false;
  const next = nextByLetter(event.key, path);
  if (next === null) return false;
  moveFocus(next);
  selectOnly(next);
  return true;
}
