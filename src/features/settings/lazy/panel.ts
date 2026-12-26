import { mount, unmount } from 'svelte';

import { loadSettingsMessages } from '@/i18n/settings';

import SettingsDialog from './SettingsDialog.svelte';

let host: HTMLElement | null = null;
let instance: Record<string, unknown> | null = null;

let opener: HTMLElement | null = null;

/** NOTE: 文言の読み込み中に 2 回目が呼ばれることがあるため、待った後に判定する。 */
export async function openSettings(): Promise<void> {
  await loadSettingsMessages();
  if (host) {
    focusPanel();
    return;
  }

  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  host = document.createElement('div');
  // body の grid に行を増やさない。
  host.style.display = 'contents';
  document.body.append(host);

  instance = mount(SettingsDialog, { target: host, props: { onclose: closeSettings } });
}

export function closeSettings(): void {
  if (!instance || !host) return;

  void unmount(instance);
  host.remove();
  instance = null;
  host = null;

  if (opener?.isConnected) opener.focus();
  opener = null;
}

export function isSettingsOpen(): boolean {
  return host !== null;
}

function focusPanel(): void {
  host?.querySelector('dialog')?.focus();
}
