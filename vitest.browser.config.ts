import { fileURLToPath, URL } from 'node:url';

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

/** jsdom はレイアウトを持たないため、高さや入力の合成に依存するテストは Chrome で動かす。 */
const executablePath = process.env['CHROME_PATH'];

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // NOTE: 実行中に依存が見つかると、Vite がページを読み込み直してテストが失敗する。
  optimizeDeps: { include: ['@testing-library/jest-dom/vitest', 'dompurify'] },
  test: {
    setupFiles: ['./tests/setup.ts', './tests/browser-setup.ts'],
    include: ['src/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      // ブラウザーをダウンロードしないよう、インストール済みの Chrome を使う。
      provider: playwright({ launchOptions: executablePath ? { executablePath } : { channel: 'chrome' } }),
      instances: [{ browser: 'chromium' }],
    },
  },
});
