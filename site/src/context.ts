import { REPOSITORY_URL } from '@/features/help/lazy/links';

import { en } from './content/en';
import { ja, type Messages } from './content/ja';
import { BASE, pathOf, type Locale, type PageId, type Route } from './routes';

export interface PageContext {
  route: Route;
  m: Messages;
  version: string;
  href: (page: PageId, locale?: Locale) => string;
  /** NOTE: `base` は Vite が HTML を処理するときに付くため、ここで付けると二重になる。 */
  asset: (path: string) => string;
  /** Vite が処理しない属性（`data-*`・`<meta>`）に使う。 */
  url: (path: string) => string;
}

export const LINKS = {
  repository: REPOSITORY_URL,
  releases: `${REPOSITORY_URL}/releases/latest`,
  changelog: `${REPOSITORY_URL}/blob/main/CHANGELOG.md`,
  bug: `${REPOSITORY_URL}/issues/new?template=bug_report.yml`,
  feature: `${REPOSITORY_URL}/issues/new?template=feature_request.yml`,
  security: `${REPOSITORY_URL}/security/policy`,
  license: `${REPOSITORY_URL}/blob/main/LICENSE`,
} as const;

const MESSAGES: Record<Locale, Messages> = { ja, en };

export function createContext(route: Route, version: string): PageContext {
  return {
    route,
    m: MESSAGES[route.locale],
    version,
    href: (page, locale = route.locale) => `${BASE}${pathOf(page, locale)}`,
    asset: (path) => `/${path}`,
    url: (path) => `${BASE}${path}`,
  };
}
