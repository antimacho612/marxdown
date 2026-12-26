import { lazyMessages } from './index';
import type { UpdateMessages } from './types';

const update = lazyMessages<UpdateMessages>({
  ja: async () => {
    const { jaUpdate } = await import('./ja/update');
    return jaUpdate;
  },
  en: async () => {
    const { enUpdate } = await import('./en/update');
    return enUpdate;
  },
});

export const tUpdate = update.messages;

export const loadUpdateMessages = update.load;
