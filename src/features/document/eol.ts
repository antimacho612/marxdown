import type { Eol } from '@/platform';

import { refreshDirty } from './dirty';
import { documentStore } from './store.svelte';

export function effectiveEol(): Eol | null {
  return documentStore.eolOverride ?? documentStore.meta?.eol ?? null;
}

export function isEolChanged(): boolean {
  return documentStore.eolOverride !== null;
}

export function nextEol(): Eol | null {
  const current = effectiveEol();
  if (current === null) return null;
  return current === 'lf' ? 'crlf' : 'lf';
}

export function toggleEol(): void {
  const meta = documentStore.meta;
  const next = nextEol();
  if (meta === null || next === null) return;

  documentStore.eolOverride = next === meta.eol ? null : next;
  refreshDirty();
}
