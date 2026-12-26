import { palette } from '@/features/palette/lazy/host';

import CommandPalette from './CommandPalette.svelte';

export function openCommandPalette(): void {
  palette.open(CommandPalette);
}
