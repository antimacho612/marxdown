import { lazyMessages } from './index';
import type { MarpMessages } from './types';

const marp = lazyMessages<MarpMessages>({
  ja: async () => {
    const { jaMarp } = await import('./ja/marp');
    return jaMarp;
  },
  en: async () => {
    const { enMarp } = await import('./en/marp');
    return enMarp;
  },
});

export const tMarp = marp.messages;

export const loadMarpMessages = marp.load;
