/** NOTE: `applyEditorTheme()` は適用済みのトークンを読むため、配色を先に注入する（ADR-0014）。 */
import { settingsStore } from '@/features/settings';
import { loadThemeCatalog, reportThemeResult, type ThemeCatalog } from '@/features/theme';

class EditorPalette {
  #catalog: ThemeCatalog | null = null;
  /** `themes/` が書き換えられたときは、id が同じでも中身が違うため `null` に戻す。 */
  #applied: string | null = null;

  async install(reapply: () => void): Promise<void> {
    const catalog = await loadThemeCatalog();
    await catalog.refreshUserThemes();
    this.#catalog = catalog;

    const reapplyAll = (): void => {
      this.#applied = null;
      reapply();
    };
    reapplyAll();
    catalog.installThemesWatch(reapplyAll);
  }

  apply(): void {
    const id = settingsStore.values['editor.theme'];
    if (!this.#catalog || id === this.#applied) return;

    this.#applied = id;
    reportThemeResult(this.#catalog.applyTheme('editor', id));
  }
}

export const editorPalette = new EditorPalette();
