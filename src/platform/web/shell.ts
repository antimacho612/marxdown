import type { UpdateInfo } from '../bindings';
import type { ShellPlatform } from '../types';

function fakeUpdate(): UpdateInfo | null {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  if (!params.has('update')) return null;
  return { version: '9.9.9', notesUrl: 'https://github.com/antimacho612/marxdown/releases' };
}

export const shell: ShellPlatform = {
  async openExternal(url) {
    globalThis.open(url, '_blank', 'noopener,noreferrer');
  },

  async openLocalFile(path) {
    console.info('[marxdown] openLocalFile', path);
  },

  async revealInFileManager() {},

  async openBundledFile(file) {
    console.info('[marxdown] openBundledFile', file);
  },

  async appInfo() {
    return { version: '0.0.0-web', os: 'ブラウザ', webview: null };
  },

  async confirmAction(message) {
    return globalThis.confirm(message);
  },

  async checkUpdate() {
    return fakeUpdate();
  },

  async installUpdate() {
    console.info('[marxdown] installUpdate（ブラウザでは何も起きない）');
    return 'up-to-date';
  },

  onUpdateAvailable(handler) {
    const info = fakeUpdate();
    if (info) setTimeout(() => handler(info), 1000);
    return () => {};
  },
};
