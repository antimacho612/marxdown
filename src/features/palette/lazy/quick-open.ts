import { openPalette } from './host';
import QuickOpen from './QuickOpen.svelte';

export function openQuickOpen(): void {
  openPalette('quick-open', QuickOpen, {});
}
