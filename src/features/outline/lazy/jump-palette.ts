import { palette } from '@/features/palette/lazy/host';

import JumpPalette from './JumpPalette.svelte';

export function openJumpPalette(): void {
  palette.open(JumpPalette);
}
