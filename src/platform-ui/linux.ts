import './linux.css';

import { getLocale, setMessageRewrite, t } from '@/i18n';

import { rewriter, suppressNativeContextMenu, type Rewrites } from './shared';

const REWRITES: Readonly<Record<'ja' | 'en', Rewrites>> = {
  ja: [
    ['エクスプローラーで表示', 'ファイルマネージャーで表示'],
    ['タスクトレイ', 'システムトレイ'],
  ],
  en: [['Reveal in File Explorer', 'Open Containing Folder']],
};

/** 文言の読み込み（`loadMessages`）の後に呼ぶ。 */
export function install(): void {
  const rewrite = rewriter(REWRITES[getLocale()]);
  rewrite(t);
  setMessageRewrite(rewrite);
  suppressNativeContextMenu();
}
