import { documentStore } from '@/features/document';
import { reloadTree } from '@/features/workspace';
import { t } from '@/i18n';
import { DEFAULT_SETTINGS, getPlatform, type Bootstrap, type Settings, type SettingsProblem } from '@/platform';

import { applyAppearance } from './appearance';

class SettingsStore {
  /** NOTE: `$effect` では適用がマイクロタスク以降になり初期フレームに間に合わないため、変更する箇所で明示的に適用する。 */
  values = $state<Settings>(DEFAULT_SETTINGS);
}

export const settingsStore = new SettingsStore();

export function initSettings(bootstrap: Bootstrap | null): void {
  settingsStore.values = bootstrap?.settings ?? DEFAULT_SETTINGS;
  applyAppearance(settingsStore.values);
}

export function installSettingsWatch(): void {
  getPlatform().settings.onSettingsChanged(() => void refreshSettings());
}

/** 保存の途中で一時的に壊れた JSON を読んだときは、いまの値を保つ。 */
export async function refreshSettings(): Promise<void> {
  let loaded;
  try {
    loaded = await getPlatform().settings.readSettings();
  } catch {
    return;
  }

  // 除外は Rust 側で適用するため、変更の有無をこちらで比較する。
  const excludeChanged = !sameStrings(settingsStore.values['explorer.exclude'], loaded.values['explorer.exclude']);

  settingsStore.values = loaded.values;
  applyAppearance(loaded.values);
  if (excludeChanged) void reloadTree();

  if (loaded.broken) {
    reportSettingsProblem(loaded.broken);
    return;
  }
  if (documentStore.notice?.message === t.settings.broken) documentStore.notice = null;
}

function sameStrings(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function reportSettingsProblem(problem: SettingsProblem | null): void {
  if (!problem) return;

  documentStore.notice = {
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
