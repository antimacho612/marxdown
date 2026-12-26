import { openLeftPane } from '@/features/panes';
import { getPlatform } from '@/platform';

import { setTreeRoot } from './tree.svelte';

export async function openFolderViaDialog(): Promise<string | null> {
  const picked = await getPlatform().explorer.pickFolder();
  if (picked === null) return null;

  await setTreeRoot(picked);
  openLeftPane();
  return picked;
}
