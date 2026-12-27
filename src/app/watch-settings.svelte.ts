import { untrack } from 'svelte';

import { reloadTree } from '@/features/explorer';
import { enabledSyntax, settingsStore } from '@/features/settings';
import { changeTracker, liveRender } from '@/features/workspace';
import { debounce } from '@/lib/debounce';
import type { Settings } from '@/platform';

/** NOTE: `settingsStore.values` は 1 項目の変更や保存の完了でもオブジェクトごと差し替わるため、値を比べないと無関係な変更で再描画される。 */
function renderSignature(values: Settings): string {
  return `${String(values['preview.softBreak'])}\n${values['preview.frontMatter']}\n${enabledSyntax(values).join(',')}`;
}

/** 入力途中のパスを読まないよう待つ。 */
const MARP_THEMES_WAIT_MS = 500;

export function watchRenderSettings(): () => void {
  let previous: string | null = null;
  let previousThemes: string | null = null;
  const renderLater = debounce(() => void liveRender.renderNow(), MARP_THEMES_WAIT_MS);

  return $effect.root(() => {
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

      renderLater.cancel();
      if (onlyThemes) renderLater();
      else void liveRender.renderNow();
    });
  });
}

/** 除外は Rust 側で適用するため、保存されてから読み直す。 */
export function watchExcluded(): () => void {
  let previous: string | null = null;

  return $effect.root(() => {
    $effect(() => {
      const excluded = settingsStore.saved['explorer.exclude'].join('\n');
      if (excluded === previous) return;
      const isFirstRun = previous === null;
      previous = excluded;
      if (!isFirstRun) untrack(() => void reloadTree());
    });
  });
}

export function watchHighlightChanges(): () => void {
  return $effect.root(() => {
    $effect(() => {
      if (!settingsStore.values['preview.highlightChanges']) untrack(() => changeTracker.clear());
    });
  });
}
