import { tick } from 'svelte';

import { openRightPane } from '@/features/panes';
import { LateTarget } from '@/lib/late-target';

export const outlineFocus = new LateTarget();

export async function showOutline(): Promise<void> {
  openRightPane();
  await tick();
  outlineFocus.request();
}
