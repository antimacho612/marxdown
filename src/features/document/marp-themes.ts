import type { MarpThemeSet } from '@/markdown/protocol';
import { getPlatform } from '@/platform';

const NO_THEMES: MarpThemeSet = { themes: [], problems: [] };

let cached: { key: string; pending: Promise<MarpThemeSet> } | null = null;

/**
 * NOTE: 同じ `paths` には同じオブジェクトを返す。
 * `markdown/marp.ts` が登録し直すかの判定に使う。
 */
export function loadMarpThemes(paths: readonly string[], fresh = false): Promise<MarpThemeSet> {
  if (paths.length === 0) return Promise.resolve(NO_THEMES);

  const key = paths.join('\n');
  if (fresh || cached?.key !== key) cached = { key, pending: read(paths) };
  return cached.pending;
}

async function read(paths: readonly string[]): Promise<MarpThemeSet> {
  try {
    return await getPlatform().settings.readMarpThemes(paths);
  } catch {
    return NO_THEMES;
  }
}
