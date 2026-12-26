import type { Component } from 'svelte';

export interface AppMenuProps {
  onclose: (refocus?: boolean) => void;
  focusLast: boolean;
}

export type AppMenu = Component<AppMenuProps>;
