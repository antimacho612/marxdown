import type { Settings } from '@/platform';

const PREFIX = 'markdown.';

/** NOTE: キャッシュの一致判定に使うため、順序を安定させる。 */
export function enabledSyntax(values: Settings): string[] {
  return Object.entries(values)
    .filter(([key, value]) => key.startsWith(PREFIX) && value === true)
    .map(([key]) => key.slice(PREFIX.length))
    .toSorted();
}
