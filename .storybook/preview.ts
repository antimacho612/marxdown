import type { Preview } from '@storybook/svelte-vite';

import '../src/styles/tokens.css';
import '../src/styles/reset.css';
import '../src/styles/shell.css';
import '../src/styles/preview/preview.css';

import { registerAppCommands } from '../src/app/commands';
import { loadMessages } from '../src/i18n';
import { loadExplorerMessages } from '../src/i18n/explorer';
import { loadHelpMessages } from '../src/i18n/help';
import { loadMarpMessages } from '../src/i18n/marp';
import { loadSettingsMessages } from '../src/i18n/settings';
import { loadUpdateMessages } from '../src/i18n/update';
import { setPlatform } from '../src/platform';
import { webPlatform } from '../src/platform/web';

registerAppCommands();

// NOTE: `src/platform/index.ts` は開発サーバーでしか `webPlatform` を選ばないため、`storybook build` 用に差し替える。
setPlatform(webPlatform);

const preview: Preview = {
  parameters: {
    backgrounds: { disable: true },
    controls: { matchers: { color: /(background|color)$/i } },
  },

  globalTypes: {
    theme: {
      description: 'テーマ',
      toolbar: {
        icon: 'circlehollow',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light' },

  loaders: [
    async () => {
      await Promise.all([
        loadMessages(),
        loadExplorerMessages(),
        loadHelpMessages(),
        loadMarpMessages(),
        loadSettingsMessages(),
        loadUpdateMessages(),
      ]);
      return {};
    },
  ],

  decorators: [
    (story, context) => {
      document.documentElement.dataset['theme'] = String(context.globals['theme']);
      return story();
    },
  ],
};

export default preview;
