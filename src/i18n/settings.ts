/** `settings.json` を読めなかったことの通知は起動時に出すため、その文言だけは `t.settings` に置く。 */
import { lazyMessages } from './index';
import type { SettingsMessages } from './types';

const settings = lazyMessages<SettingsMessages>({
  ja: async () => {
    const { jaSettings } = await import('./ja/settings');
    return jaSettings;
  },
  en: async () => {
    const { enSettings } = await import('./en/settings');
    return enSettings;
  },
});

export const tSettings = settings.messages;

export const loadSettingsMessages = settings.load;
