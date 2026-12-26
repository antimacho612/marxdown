// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { viewStore } from '@/features/view';
import type { DirEntry, Platform } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { openFolderViaDialog } from './open-folder';
import { setTreeRoot, treeStore } from './tree.svelte';

const disk: Record<string, DirEntry[]> = {
  'C:/work': [{ name: 'readme.md', path: 'C:/work/readme.md', dir: false }],
};

let pickFolder: Mock<Platform['explorer']['pickFolder']>;

beforeEach(async () => {
  pickFolder = vi.fn(() => Promise.resolve<string | null>('C:/work'));
  stubPlatform({ explorer: { pickFolder, listDir: (path: string) => Promise.resolve(disk[path] ?? []) } });
  await setTreeRoot(null);
  viewStore.panes.left.open = false;
});

describe('フォルダを開く', () => {
  it('選ばれたフォルダを基点にして読み込む', async () => {
    const picked = await openFolderViaDialog();

    expect(picked).toBe('C:/work');
    expect(treeStore.root).toBe('C:/work');
    expect(treeStore.entries['C:/work']).toHaveLength(1);
  });

  it('レフトペインを開く', async () => {
    await openFolderViaDialog();

    expect(viewStore.panes.left.open).toBe(true);
  });

  it('取り消したら基点もペインも変わらない', async () => {
    pickFolder.mockResolvedValueOnce(null);

    const picked = await openFolderViaDialog();

    expect(picked).toBeNull();
    expect(treeStore.root).toBeNull();
    expect(viewStore.panes.left.open).toBe(false);
  });
});
