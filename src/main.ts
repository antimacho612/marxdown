// NOTE: ここに import を足すとクリティカルパスに含まれる。

import '@/styles/tokens.css';
import '@/styles/reset.css';
import '@/styles/shell.css';
import '@/styles/preview/preview.css';

// NOTE: 動的 import にすると、size-limit の `main-*.js` の計測から Svelte が外れる。
import { mount } from 'svelte';

import App from '@/app/App.svelte';
import { createApp } from '@/app/create-app';
import { loadMessages, resolveLocale, setLocale } from '@/i18n';
import { getPlatform } from '@/platform';

const root = document.getElementById('root');

function renderShell(): void {
  if (!root) return;
  mount(App, { target: root });
}

const platform = getPlatform();
const bootstrap = platform.lifecycle.getBootstrap();

// NOTE: 本文の面は `index.html` で `lang="ja"` に固定している。
// 表示言語に合わせると、漢字の字形が変わる。
const locale = resolveLocale(bootstrap?.settings['ui.language'] ?? 'auto', navigator.languages);
setLocale(locale);
document.documentElement.lang = locale;

const os = bootstrap?.platform;
const osSupport =
  os === 'macos' ? import('@/platform-ui/macos') : os === 'linux' ? import('@/platform-ui/linux') : undefined;

void Promise.all([loadMessages(), osSupport]).then(([, support]) => {
  support?.install();
  return createApp(platform).start(renderShell);
});
