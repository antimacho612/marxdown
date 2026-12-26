import { t } from '@/i18n';
import type { Encoding } from '@/platform';

import { reloadCurrent } from './open';
import { documentStore } from './store.svelte';

export const ENCODINGS: readonly Encoding[] = ['utf8', 'utf16-le', 'utf16-be', 'shift-jis', 'euc-jp'];

export async function reinterpret(encoding: Encoding): Promise<void> {
  const meta = documentStore.meta;
  if (meta === null || meta.encoding === encoding) return;

  await reloadCurrent({ encoding, status: t.status.reinterpreted(t.status.encoding[encoding]) });
}
