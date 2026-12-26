import { renderNow } from '@/features/document';
import { enabledSyntax, settingsStore } from '@/features/settings';
import type { Settings } from '@/platform';

/** NOTE: `settingsStore.values` は 1 項目の変更や保存の完了でもオブジェクトごと差し替わるため、値を比べないと無関係な変更で再描画される。 */
function renderSignature(values: Settings): string {
  return `${String(values['preview.softBreak'])}\n${values['preview.frontMatter']}\n${enabledSyntax(values).join(',')}`;
}

/** 入力途中のパスを読まないよう待つ。 */
const MARP_THEMES_WAIT_MS = 500;

export function installSoftBreakRerender(): void {
  let previous: string | null = null;
  let previousThemes: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  $effect.root(() => {
    $effect(() => {
      const signature = renderSignature(settingsStore.values);
      const themes = settingsStore.values['marp.themes'].join('\n');
      if (signature === previous && themes === previousThemes) return;

      // 開いている本文は現在の設定で描画済みのため、初回は何もしない。
      const isFirstRun = previous === null;
      const onlyThemes = signature === previous;
      previous = signature;
      previousThemes = themes;
      if (isFirstRun) return;

      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (!onlyThemes) {
        void renderNow();
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        void renderNow();
      }, MARP_THEMES_WAIT_MS);
    });
  });
}
