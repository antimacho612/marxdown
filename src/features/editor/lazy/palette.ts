/** NOTE: `applyEditorTheme()` は適用済みのトークンを読むため、配色を先に注入する（ADR-0014）。 */
import { settingsStore } from '@/features/settings';
import { loadThemeCatalog, reportThemeResult } from '@/features/theme';

type Catalog = Awaited<ReturnType<typeof loadThemeCatalog>>;

let catalog: Catalog | null = null;

/** `themes/` が書き換えられたときは、id が同じでも中身が違うため `null` に戻す。 */
let applied: string | null = null;

export async function installEditorPalette(reapply: () => void): Promise<void> {
  catalog = await loadThemeCatalog();
  await catalog.refreshUserThemes();
  applied = null;
  reapply();

  catalog.installThemesWatch(() => {
    applied = null;
    reapply();
  });
}

export function applyEditorPalette(): void {
  const id = settingsStore.values['editor.theme'];
  if (!catalog || id === applied) return;

  applied = id;
  reportThemeResult(catalog.applyTheme('editor', id));
}
