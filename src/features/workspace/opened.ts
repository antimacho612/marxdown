import type { OpenerConfig } from '@/features/document';

import { forgetRecent, rememberRecent } from './recent.svelte';
import { adoptOpened, stashShown, targetTabKey } from './tabs.svelte';

export function workspaceOpenerHooks(): Pick<
  OpenerConfig,
  'beforeSwitch' | 'onSwitched' | 'onOpened' | 'onMissing' | 'targetKey'
> {
  return {
    beforeSwitch: stashShown,
    onSwitched: adoptOpened,
    onOpened: (meta, { remember }) => {
      if (remember && meta.path !== null) void rememberRecent(meta.path);
    },
    onMissing: (path) => void forgetRecent(path),
    targetKey: targetTabKey,
  };
}
