/** NOTE: 同じ id を持つシェル側の要素へ移動しないよう、`container` の中だけを探す。 */
export function scrollToAnchor(container: HTMLElement, rawId: string): boolean {
  const id = safeDecode(rawId);
  if (id === '') return false;

  const target =
    container.querySelector(`[id="${cssEscape(id)}"]`) ?? container.querySelector(`[name="${cssEscape(id)}"]`);
  if (!target) return false;

  target.scrollIntoView({ block: 'start', behavior: 'auto' });
  return true;
}

export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** NOTE: jsdom には `CSS.escape` が無い場合がある。 */
function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(value)
    : value.replace(/["\\]/g, '\\$&');
}
