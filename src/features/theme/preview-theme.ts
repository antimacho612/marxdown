import { clearTheme, injectTheme, type ApplyResult } from './inject';
import { loadThemeCatalog, type ThemeCatalog } from './load-catalog';
import { reportThemeResult } from './notice';

export const DEFAULT_THEME_ID = 'default';

interface Declarations {
  id: string;
  declarations: string;
}

export class PreviewTheme {
  /** `themes/` の配色を選んでいるときだけ値が入る。 */
  #primed: Declarations | null = null;
  /** 取得を待つ間に選択が変わったかの判定に使う。 */
  #selected: string = DEFAULT_THEME_ID;
  #catalog: ThemeCatalog | null = null;
  #applying: Promise<void> | null = null;
  /** 通知は本文を描いた後に出すため、結果を保持する。 */
  #result: ApplyResult = 'default';
  /** NOTE: 起動中は本文の描画が通知を閉じるため、描き終わるまで抑える。 */
  #notifies = false;

  /** 起動時に受け取った配色を渡しておくと、`apply` が同期的に適用する。 */
  prime(theme: Declarations | null): void {
    this.#primed = theme;
  }

  apply(id: string): void {
    this.#selected = id;
    this.#applying = null;

    if (id === DEFAULT_THEME_ID) {
      clearTheme('preview');
      this.#settle('default');
      return;
    }

    if (this.#primed?.id === id) {
      this.#settle(injectTheme('preview', id, this.#primed.declarations));
      return;
    }

    this.#applying = this.#applyFromCatalog(id);
  }

  whenApplied(): Promise<void> {
    return this.#applying ?? Promise.resolve();
  }

  enableNotices(): void {
    this.#notifies = true;
    reportThemeResult(this.#result);
  }

  async watch(): Promise<void> {
    if (this.#selected === DEFAULT_THEME_ID) return;
    this.#watchFiles(await this.#load());
  }

  async #load(): Promise<ThemeCatalog> {
    this.#catalog = await loadThemeCatalog();
    return this.#catalog;
  }

  async #applyFromCatalog(id: string): Promise<void> {
    const catalog = await this.#load();
    await catalog.refreshUserThemes();
    if (this.#selected !== id) return;

    this.#settle(catalog.applyTheme('preview', id));
    this.#watchFiles(catalog);
  }

  #watchFiles(catalog: ThemeCatalog): void {
    catalog.installThemesWatch(this.#reapply);
  }

  /** NOTE: 登録の重複を同じ関数かどうかで判定するため、メソッドにしない。 */
  readonly #reapply = (): void => {
    this.#primed = null;
    if (!this.#catalog || this.#selected === DEFAULT_THEME_ID) return;
    this.#settle(this.#catalog.applyTheme('preview', this.#selected));
  };

  #settle(result: ApplyResult): void {
    this.#result = result;
    if (this.#notifies) reportThemeResult(result);
  }
}

export const previewTheme = new PreviewTheme();
