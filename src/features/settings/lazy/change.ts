import { describeOpenError, documentStore } from '@/features/document';
import { reloadTree } from '@/features/workspace';
import {
  clampSetting,
  DEFAULT_SETTINGS,
  getPlatform,
  isNumericKey,
  type Settings,
  type SettingsPatch,
} from '@/platform';

import { applyAppearance } from '../appearance';
import { settingsStore } from '../store.svelte';

const PERSIST_DEBOUNCE_MS = 400;

let timer: ReturnType<typeof setTimeout> | null = null;

/** `null` はキーの削除を表す。 */
let pending: SettingsPatch = {};

export function changeSetting<K extends keyof Settings>(key: K, value: Settings[K] | null): void {
  const resolved = resolve(key, value);

  settingsStore.values = { ...settingsStore.values, [key]: resolved };
  applyAppearance(settingsStore.values);

  pending = { ...pending, [key]: resolved === DEFAULT_SETTINGS[key] ? null : resolved };
  schedulePersist();
}

function resolve<K extends keyof Settings>(key: K, value: Settings[K] | null): Settings[K] {
  if (value === null) return DEFAULT_SETTINGS[key];
  if (isNumericKey(key) && typeof value === 'number') {
    return clampSetting(key, value) as Settings[K];
  }
  return value;
}

function schedulePersist(): void {
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void persist();
  }, PERSIST_DEBOUNCE_MS);
}

async function persist(): Promise<void> {
  const patch = pending;
  pending = {};
  if (Object.keys(patch).length === 0) return;

  let saved: Settings;
  try {
    saved = await getPlatform().settings.writeSettings(patch);
  } catch (e) {
    // NOTE: 画面には反映されて見えるため、書き込みの失敗は必ず通知する。
    documentStore.notice = { level: 'error', message: describeOpenError(e, '') };
    return;
  }

  // 保存の間に変更があれば、古い結果で上書きしない。
  if (Object.keys(pending).length > 0) return;

  settingsStore.values = saved;
  applyAppearance(saved);

  // 打鍵のたびに読み直さないよう、保存の後に行う。
  if ('explorer.exclude' in patch) void reloadTree();
}

export async function flushSettingWrites(): Promise<void> {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  await persist();
}
