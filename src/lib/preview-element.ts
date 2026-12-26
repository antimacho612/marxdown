/** `index.html` のプレビューの要素と一致させる。 */
export const PREVIEW_SELECTOR = '#mx-preview';

export function previewElement(): HTMLElement | null {
  return document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
}
