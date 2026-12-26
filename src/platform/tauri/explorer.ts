import { invoke } from '@tauri-apps/api/core';

import { MARKDOWN_EXTENSIONS } from '@/lib/path';

import type { DirEntry, DirTree, EntriesMoved, EntriesRemoved, FileChange, FileList, Moved } from '../bindings';
import type { ExplorerPlatform } from '../types';
import { listenHere, subscribe } from './events';

const EVENT_DIR_CHANGED = 'marxdown://dir-changed';
const EVENT_ENTRIES_MOVED = 'marxdown://entries-moved';
const EVENT_ENTRIES_REMOVED = 'marxdown://entries-removed';

export const explorer: ExplorerPlatform = {
  pickFolder() {
    return invoke<string | null>('pick_folder');
  },

  openDroppedFolder(path) {
    return invoke<string>('open_dropped_folder', { path });
  },

  listDir(path, root) {
    return invoke<DirEntry[]>('list_dir', { path, root });
  },

  listFiles(root) {
    return invoke<FileList>('list_files', { path: root, extensions: MARKDOWN_EXTENSIONS });
  },

  listTree(path, root) {
    return invoke<DirTree>('list_tree', { path, root });
  },

  watchTree(dirs) {
    return invoke<void>('watch_tree', { dirs });
  },

  onDirChanged(handler) {
    return subscribe(() => listenHere<FileChange>(EVENT_DIR_CHANGED, (event) => handler(event.payload.path)));
  },

  createEntry(parent, name, dir) {
    return invoke<string>('create_entry', { parent, name, dir });
  },

  renameEntry(path, newName) {
    return invoke<Moved>('rename_entry', { path, newName });
  },

  moveEntries(paths, dest) {
    return invoke<Moved[]>('move_entries', { paths, dest });
  },

  copyEntries(paths, dest) {
    return invoke<string[]>('copy_entries', { paths, dest });
  },

  trashEntries(paths) {
    return invoke<string[]>('trash_entries', { paths });
  },

  importDropped(paths, dest) {
    return invoke<string[]>('import_dropped', { paths, dest });
  },

  onEntriesMoved(handler) {
    return subscribe(() => listenHere<EntriesMoved>(EVENT_ENTRIES_MOVED, (event) => handler(event.payload)));
  },

  onEntriesRemoved(handler) {
    return subscribe(() => listenHere<EntriesRemoved>(EVENT_ENTRIES_REMOVED, (event) => handler(event.payload)));
  },
};
