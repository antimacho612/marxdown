import { once } from '@/lib/once';

export const loadThemeCatalog = once(() => import('./lazy/catalog'));

export type ThemeCatalog = Awaited<ReturnType<typeof loadThemeCatalog>>;
