import { palette } from './host';
import QuickOpen from './QuickOpen.svelte';

export function openQuickOpen(): void {
  palette.open(QuickOpen);
}
