import { openPalette } from '@/features/palette/lazy/host';

import CommandPalette from './CommandPalette.svelte';

export function openCommandPalette(): void {
  openPalette('command', CommandPalette, {});
}
