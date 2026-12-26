import { lazyMessages } from './index';
import type { ExplorerMessages } from './types';

const explorer = lazyMessages<ExplorerMessages>({
  ja: async () => {
    const { jaExplorer } = await import('./ja/explorer');
    return jaExplorer;
  },
  en: async () => {
    const { enExplorer } = await import('./en/explorer');
    return enExplorer;
  },
});

export const tExplorer = explorer.messages;

export const loadExplorerMessages = explorer.load;
