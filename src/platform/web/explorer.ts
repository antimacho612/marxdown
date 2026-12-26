import type { ExplorerPlatform } from '../types';

function unsupported(): { kind: 'io'; message: string } {
  return { kind: 'io', message: 'dev:web の仮想 FS では扱えない' };
}

export const explorer: ExplorerPlatform = {
  async pickFolder() {
    const name = globalThis.prompt('開くフォルダ名（dev:web の仮想 FS）', 'virtual');
    return name === null || name.trim() === '' ? null : `/${name.trim()}`;
  },

  async openDroppedFolder() {
    throw unsupported();
  },

  async listDir() {
    return [];
  },

  async listFiles() {
    return { files: [], truncated: false };
  },

  async listTree() {
    return { name: '', nodes: [], truncated: false };
  },

  async watchTree() {},

  onDirChanged() {
    return () => {};
  },

  async createEntry() {
    throw unsupported();
  },

  async renameEntry() {
    throw unsupported();
  },

  async moveEntries() {
    throw unsupported();
  },

  async copyEntries() {
    throw unsupported();
  },

  async trashEntries() {
    throw unsupported();
  },

  async importDropped() {
    throw unsupported();
  },

  onEntriesMoved() {
    return () => {};
  },

  onEntriesRemoved() {
    return () => {};
  },
};
