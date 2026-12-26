import { fileURLToPath, URL } from 'node:url';

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [svelte()],

  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    // NOTE: サーバ版の Svelte ではルーンが値を更新しない。
    conditions: ['browser'],
  },
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    benchmark: {
      include: ['src/**/*.bench.ts', 'bench/**/*.bench.ts'],
    },
    // 既定は node。DOM が要るテストはファイル冒頭に `// @vitest-environment jsdom` を書く。
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'app',
          include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.{ts,tsx}'],
          exclude: ['src/**/*.browser.test.ts'],
          // NOTE: 既定の pool はファイルごとに jsdom を読み込み直し、その時間がテスト本体を上回る。
          pool: 'vmThreads',
        },
      },
      {
        extends: true,
        // NOTE: `src/server` が読み込む jsdom は、vm の中では評価できない。
        test: { name: 'site', include: ['site/src/**/*.test.ts'] },
      },
    ],
  },
});
