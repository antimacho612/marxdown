import CommandPalette from './CommandPalette.svelte';
import { openPalette } from './host';

export function openCommandPalette(): void {
  openPalette('command', CommandPalette, {});
}
