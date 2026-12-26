import { mount, unmount, type Component } from 'svelte';

import { bindKeys } from '@/lib/shortcuts';

let host: HTMLElement | null = null;
let instance: Record<string, unknown> | null = null;
let unbind: (() => void) | null = null;

let opener: HTMLElement | null = null;

let current: string | null = null;

export function openPalette<P extends Record<string, unknown>>(
  id: string,
  component: Component<P & { onclose: () => void }>,
  props: P,
): void {
  if (current === id) {
    focusInput();
    return;
  }
  closePalette();

  current = id;
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  host = document.createElement('div');
  // body の grid に行を増やさない。
  host.style.display = 'contents';
  document.body.append(host);

  instance = mount(component, { target: host, props: { ...props, onclose: closePalette } });

  unbind = bindKeys([{ key: 'Escape', run: () => closePalette() }]);
}

export function closePalette(): void {
  if (!instance || !host) return;

  unbind?.();
  unbind = null;
  void unmount(instance);
  host.remove();
  instance = null;
  host = null;
  current = null;

  if (opener?.isConnected) opener.focus();
  opener = null;
}

function focusInput(): void {
  const input = host?.querySelector('input');
  input?.select();
  input?.focus();
}
