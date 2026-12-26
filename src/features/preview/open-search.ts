import { previewElement } from '@/lib/preview-element';

export async function openSearchLazily(): Promise<(() => void) | null> {
  const container = previewElement();
  if (!container) return null;
  const { openSearch, closeSearch } = await import('./lazy/search');
  openSearch(container);
  return closeSearch;
}
