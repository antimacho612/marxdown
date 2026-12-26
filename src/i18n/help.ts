import { lazyMessages } from './index';
import type { HelpMessages } from './types';

const help = lazyMessages<HelpMessages>({
  ja: async () => {
    const { jaHelp } = await import('./ja/help');
    return jaHelp;
  },
  en: async () => {
    const { enHelp } = await import('./en/help');
    return enHelp;
  },
});

export const tHelp = help.messages;

export const loadHelpMessages = help.load;
