import { once } from '@/lib/once';
import { getPlatform, type UserTheme } from '@/platform';

import { clearTheme, injectTheme, type ApplyResult, type Surface } from '../inject';
import { declarations, type Preset, type ThemeSummary } from './preset';
import { PRESETS } from './presets';

const DEFAULT_ID = 'default';

const userThemes = new Map<string, UserTheme>();

export type { ApplyResult } from '../inject';

export async function refreshUserThemes(): Promise<void> {
  let loaded: readonly UserTheme[];
  try {
    loaded = await getPlatform().settings.listUserThemes();
  } catch {
    return;
  }

  userThemes.clear();
  for (const theme of loaded) userThemes.set(theme.id, theme);
}

export function listThemes(): ThemeSummary[] {
  const summaries: ThemeSummary[] = [];

  for (const [id, theme] of userThemes) {
    summaries.push(summary(id, id, schemeOf(theme.declarations), true));
  }
  for (const [id, preset] of Object.entries(PRESETS) as [string, Preset][]) {
    if (userThemes.has(id)) continue;
    summaries.push(summary(id, preset.label, preset.scheme, false));
  }

  return summaries;
}

function summary(id: string, label: string, scheme: 'light' | 'dark' | undefined, user: boolean): ThemeSummary {
  return scheme === undefined ? { id, label, user } : { id, label, scheme, user };
}

/** NOTE: 存在しない id は既定に置き換えず `unknown` を返す（ADR-0014 §3.3）。 */
export function applyTheme(surface: Surface, id: string): ApplyResult {
  if (id === DEFAULT_ID) {
    clearTheme(surface);
    return 'default';
  }

  const body = bodyOf(id);
  if (body === null) {
    clearTheme(surface);
    return 'unknown';
  }

  return injectTheme(surface, id, body);
}

const reappliers = new Set<() => void>();

const watchUserThemes = once(() => {
  getPlatform().settings.onUserThemesChanged(() => {
    void refreshUserThemes().then(() => {
      for (const fn of reappliers) fn();
      return null;
    });
  });
});

export function installThemesWatch(reapply: () => void): void {
  reappliers.add(reapply);
  watchUserThemes();
}

/** 同じ id なら `themes/` のファイルを優先する。 */
function bodyOf(id: string): string | null {
  const user = userThemes.get(id);
  if (user) return user.declarations;

  const preset = (PRESETS as Record<string, Preset>)[id];
  return preset ? declarations(preset) : null;
}

function schemeOf(text: string): 'light' | 'dark' | undefined {
  const found = /color-scheme\s*:\s*(light|dark)\b/iu.exec(text);
  return found ? (found[1]?.toLowerCase() as 'light' | 'dark') : undefined;
}
