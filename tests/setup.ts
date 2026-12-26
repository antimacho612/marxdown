import '@testing-library/jest-dom/vitest';

import { afterAll, vi } from 'vitest';

import { t } from '@/i18n';
import { tExplorer } from '@/i18n/explorer';
import { tHelp } from '@/i18n/help';
import { ja } from '@/i18n/ja/core';
import { jaExplorer } from '@/i18n/ja/explorer';
import { jaHelp } from '@/i18n/ja/help';
import { jaMarp } from '@/i18n/ja/marp';
import { jaSettings } from '@/i18n/ja/settings';
import { jaUpdate } from '@/i18n/ja/update';
import { tMarp } from '@/i18n/marp';
import { tSettings } from '@/i18n/settings';
import { tUpdate } from '@/i18n/update';

Object.assign(t, ja);
Object.assign(tExplorer, jaExplorer);
Object.assign(tHelp, jaHelp);
Object.assign(tMarp, jaMarp);
Object.assign(tSettings, jaSettings);
Object.assign(tUpdate, jaUpdate);

// NOTE: 動的 import が終わる前に環境が破棄されると、テストが成功していても実行全体が失敗する。
afterAll(() => vi.dynamicImportSettled());

/* NOTE: Monaco がモジュールの評価時に参照するため、テストファイルの中で追加しても間に合わない。 */
if (typeof document !== 'undefined') {
  document.queryCommandSupported ??= () => false;

  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };

  globalThis.matchMedia ??= ((): MediaQueryList =>
    ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof globalThis.matchMedia;

  // NOTE: jsdom の canvas は描画コンテキストを返さず、Monaco がスクロールバーの印を描画するときに例外になる。
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    if (!this.classList.contains('decorationsOverviewRuler')) return null;
    return { clearRect: () => {}, fillRect: () => {} };
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
