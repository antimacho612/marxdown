import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

export default {
  preprocess: vitePreprocess(),

  compilerOptions: {
    runes: true,
  },

  vitePlugin: {
    // NOTE: `@storybook/addon-svelte-csf` など、依存パッケージに legacy 構文が残っている。
    dynamicCompileOptions({ filename }) {
      if (filename.includes('node_modules')) return { runes: undefined };
      return {};
    },
  },
};
