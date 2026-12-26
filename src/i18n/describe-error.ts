import { errorKind } from '@/lib/error';

import { t } from '.';

export function describeOpenError(e: unknown, path: string): string {
  const kind = errorKind(e);
  if (kind !== null) {
    const entry = (t.error as Record<string, unknown>)[kind];
    if (typeof entry === 'function') return (entry as (p: string) => string)(path);
    if (typeof entry === 'string') return entry;
  }
  return t.error.unexpected;
}
