import { openPalette } from '@/features/palette/lazy/host';

import JumpPalette from './JumpPalette.svelte';

export function openJumpPalette(): void {
  openPalette('jump', JumpPalette, {});
}
