import { clearTheme, injectTheme, type ApplyResult } from './inject';
import type * as CatalogModule from './lazy/catalog';
import { reportThemeResult } from './notice';

export { clearTheme, injectTheme } from './inject';
export type { ApplyResult, Surface } from './inject';
export type { ThemeSummary } from './lazy/preset';
export { reportThemeResult } from './notice';

type Catalog = typeof CatalogModule;

export const DEFAULT_THEME_ID = 'default';

let catalogPending: Promise<Catalog> | null = null;

let catalog: Catalog | null = null;

export function loadThemeCatalog(): Promise<Catalog> {
  catalogPending ??= loadOnce();
  return catalogPending;
}

async function loadOnce(): Promise<Catalog> {
  catalog = await import('./lazy/catalog');
  return catalog;
}

interface Declarations {
  id: string;
  declarations: string;
}

/** `themes/` の配色を選んでいるときだけ値が入る。 */
let primed: Declarations | null = null;

/** 取得を待つ間に選択が変わったかの判定に使う。 */
let selected: string = DEFAULT_THEME_ID;

let previewPending: Promise<void> | null = null;

/** 通知は本文を描いた後に出すため、結果を保持する。 */
let previewResult: ApplyResult = 'default';

/** NOTE: 起動中は本文の描画が通知を閉じるため、描き終わるまで抑える。 */
let notifies = false;

export function primePreviewTheme(theme: Declarations | null): void {
  primed = theme;
}

export function applyPreviewTheme(id: string): void {
  selected = id;
  previewPending = null;

  if (id === DEFAULT_THEME_ID) {
    clearTheme('preview');
    settle('default');
    return;
  }

  if (primed?.id === id) {
    settle(injectTheme('preview', id, primed.declarations));
    return;
  }

  previewPending = applyFromCatalog(id);
}

export function awaitPreviewTheme(): Promise<void> {
  return previewPending ?? Promise.resolve();
}

export function enableThemeNotices(): void {
  notifies = true;
  reportThemeResult(previewResult);
}

export async function installPreviewThemeWatch(): Promise<void> {
  if (selected === DEFAULT_THEME_ID) return;

  const loaded = await loadThemeCatalog();
  loaded.installThemesWatch(reapplyPreview);
}

async function applyFromCatalog(id: string): Promise<void> {
  const loaded = await loadThemeCatalog();
  await loaded.refreshUserThemes();

  if (selected !== id) return;

  settle(loaded.applyTheme('preview', id));
  loaded.installThemesWatch(reapplyPreview);
}

function reapplyPreview(): void {
  primed = null;
  if (!catalog || selected === DEFAULT_THEME_ID) return;

  settle(catalog.applyTheme('preview', selected));
}

function settle(result: ApplyResult): void {
  previewResult = result;
  if (notifies) reportThemeResult(result);
}
