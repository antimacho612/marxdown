import type { Component } from 'svelte';

export type StatusMenuKind = 'encoding' | 'mode' | 'zoom';

export interface StatusMenuAnchor {
  /** パネルの幅は開くまで分からないため、はみ出す側の端に揃える。 */
  side: 'left' | 'right';
  inset: number;
  bottom: number;
}

export interface StatusMenuProps {
  kind: StatusMenuKind;
  anchor: StatusMenuAnchor;
  onclose: (refocus?: boolean) => void;
}

export type StatusMenu = Component<StatusMenuProps>;
