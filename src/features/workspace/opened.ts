import type { OpenerConfig } from '@/features/document';

import { forgetRecent, rememberRecent } from './recent.svelte';

export function recentHooks(): Pick<OpenerConfig, 'onOpened' | 'onMissing'> {
  return {
    onOpened: (meta, { remember }) => {
      if (remember && meta.path !== null) void rememberRecent(meta.path);
    },
    onMissing: (path) => void forgetRecent(path),
  };
}
