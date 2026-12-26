import { Overlay } from '@/lib/overlay';

import AboutDialog from './AboutDialog.svelte';

const about = new Overlay({ focus: 'dialog' });

export function openAbout(): void {
  about.open(AboutDialog);
}
