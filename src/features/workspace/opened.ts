import type { OpenerConfig } from '@/features/document';

import { forgetRecent, rememberRecent } from './recent.svelte';
import { adoptOpened, targetTabKey } from './tabs.svelte';

export function workspaceOpenerHooks(): Pick<OpenerConfig, 'onOpened' | 'onMissing' | 'targetKey'> {
  return {
    onOpened: (meta, { remember }) => {
      adoptOpened(meta);
      if (remember && meta.path !== null) void rememberRecent(meta.path);
    },
    onMissing: (path) => void forgetRecent(path),
    targetKey: targetTabKey,
  };
}
