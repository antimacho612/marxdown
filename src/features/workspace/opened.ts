import type { OpenerConfig } from '@/features/document';

import { forgetRecent, rememberRecent } from './recent.svelte';
import { stashShown, targetTab } from './tabs.svelte';

export function workspaceOpenerHooks(): Pick<OpenerConfig, 'beforeSwitch' | 'onOpened' | 'onMissing' | 'target'> {
  return {
    beforeSwitch: stashShown,
    onOpened: (meta, { remember }) => {
      if (remember && meta.path !== null) void rememberRecent(meta.path);
    },
    onMissing: (path) => void forgetRecent(path),
    target: targetTab,
  };
}
