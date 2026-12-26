export const LOCALES = ['ja', 'en'] as const;

export type Locale = (typeof LOCALES)[number];

export type PageId = 'home' | 'start' | 'shortcuts' | 'syntax' | 'settings';

export const GUIDE_PAGES = ['start', 'shortcuts', 'syntax', 'settings'] as const satisfies readonly PageId[];

export type GuidePageId = (typeof GUIDE_PAGES)[number];

/** GitHub Pages の公開先のため、リポジトリ名と一致させる。 */
export const BASE = '/marxdown/';

export interface Route {
  page: PageId;
  locale: Locale;
  path: string;
}

const SEGMENTS: Record<PageId, string> = {
  home: '',
  start: 'guide/',
  shortcuts: 'guide/shortcuts/',
  syntax: 'guide/syntax/',
  settings: 'guide/settings/',
};

export function pathOf(page: PageId, locale: Locale): string {
  return `${locale === 'ja' ? '' : `${locale}/`}${SEGMENTS[page]}`;
}

export const ROUTES: readonly Route[] = LOCALES.flatMap((locale) =>
  (Object.keys(SEGMENTS) as PageId[]).map((page) => ({ page, locale, path: pathOf(page, locale) })),
);

export function findRoute(path: string): Route | undefined {
  const normalized = path.replace(/^\/+/, '').replace(/index\.html$/, '');
  return ROUTES.find((route) => route.path === normalized);
}
