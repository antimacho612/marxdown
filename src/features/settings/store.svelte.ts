import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { DEFAULT_SETTINGS, getPlatform, type Bootstrap, type Settings, type SettingsProblem } from '@/platform';

import { applyAppearance } from './appearance';

class SettingsStore {
  /** NOTE: `$effect` では適用がマイクロタスク以降になり初期フレームに間に合わないため、変更する箇所で明示的に適用する。 */
  values = $state<Settings>(DEFAULT_SETTINGS);

  /** Rust 側へ保存済みの値。Rust 側で適用する設定は、こちらが変わってから読み直す。 */
  saved = $state.raw<Settings>(DEFAULT_SETTINGS);

  /** 保存済みの値に揃えて、画面に適用する。 */
  sync(values: Settings): void {
    this.values = values;
    this.saved = values;
    applyAppearance(values);
  }
}

export const settingsStore = new SettingsStore();

export function initSettings(bootstrap: Bootstrap | null): void {
  settingsStore.sync(bootstrap?.settings ?? DEFAULT_SETTINGS);
}

export function installSettingsWatch(): () => void {
  return getPlatform().settings.onSettingsChanged(() => void refreshSettings());
}

/** 保存の途中で一時的に壊れた JSON を読んだときは、いまの値を保つ。 */
export async function refreshSettings(): Promise<void> {
  let loaded;
  try {
    loaded = await getPlatform().settings.readSettings();
  } catch {
    return;
  }

  settingsStore.sync(loaded.values);

  if (loaded.broken) {
    reportSettingsProblem(loaded.broken);
    return;
  }
  if (noticeStore.current?.message === t.settings.broken) noticeStore.current = null;
}

export function reportSettingsProblem(problem: SettingsProblem | null): void {
  if (!problem) return;

  noticeStore.current = {
    level: 'error',
    message: t.settings.broken,
    actions: [
      {
        label: t.settings.openFile,
        run: () => void getPlatform().settings.openSettingsFile(),
      },
    ],
  };
}
