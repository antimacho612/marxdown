import { mount, unmount } from 'svelte';

import AboutDialog from './AboutDialog.svelte';

let host: HTMLElement | null = null;
let instance: Record<string, unknown> | null = null;

let opener: HTMLElement | null = null;

export function openAbout(): void {
  if (host) {
    host.querySelector('dialog')?.focus();
    return;
  }

  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  host = document.createElement('div');
  // body の grid に行を増やさない。
  host.style.display = 'contents';
  document.body.append(host);

  instance = mount(AboutDialog, { target: host, props: { onclose: closeAbout } });
}

export function closeAbout(): void {
  if (!instance || !host) return;

  void unmount(instance);
  host.remove();
  instance = null;
  host = null;

  if (opener?.isConnected) opener.focus();
  opener = null;
}
