import type { WindowsPlatform } from '../types';
import { adoptFile } from './store';

export const windows: WindowsPlatform = {
  async minimizeWindow() {},

  async toggleMaximizeWindow() {},

  async closeWindow() {},

  async isWindowMaximized() {
    return false;
  },

  onWindowMaximizedChanged() {
    return () => {};
  },

  async setSnapLayoutsTarget() {},

  onMaximizeHoverChanged() {
    return () => {};
  },

  async openSatellite() {
    console.info('[marxdown] openSatellite（ブラウザでは何も起きない）');
  },

  async stashTransfer() {
    return 0;
  },

  async takeTransfer() {
    return null;
  },

  // NOTE: 成功として扱うと、呼び出し側が元のタブを閉じる。
  async sendTabToWindow(target) {
    throw { kind: 'not-found', message: target };
  },

  onTabArrive() {
    return () => {};
  },

  async beginTabDrag() {},

  async moveTabDrag() {},

  async endTabDrag() {
    return null;
  },

  onTabDragOver() {
    return () => {};
  },

  onDragDrop(handler) {
    const onOver = (e: DragEvent) => {
      e.preventDefault();
      handler({ type: 'over', x: e.clientX, y: e.clientY });
    };
    const onLeave = () => handler({ type: 'leave' });
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])];
      void Promise.all(files.map(adoptFile)).then((paths) => {
        handler({ type: 'drop', paths: paths.filter((p): p is string => p !== null), x: e.clientX, y: e.clientY });
        return paths;
      });
    };

    globalThis.addEventListener('dragover', onOver);
    globalThis.addEventListener('dragleave', onLeave);
    globalThis.addEventListener('drop', onDrop);

    return () => {
      globalThis.removeEventListener('dragover', onOver);
      globalThis.removeEventListener('dragleave', onLeave);
      globalThis.removeEventListener('drop', onDrop);
    };
  },
};
