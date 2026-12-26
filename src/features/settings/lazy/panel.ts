import { loadSettingsMessages } from '@/i18n/settings';
import { Overlay } from '@/lib/overlay';

import SettingsDialog from './SettingsDialog.svelte';

const panel = new Overlay({ focus: 'dialog' });

export async function openSettings(): Promise<void> {
  await loadSettingsMessages();
  panel.open(SettingsDialog);
}
