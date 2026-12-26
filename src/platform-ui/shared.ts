export type Rewrites = readonly (readonly [from: string, to: string])[];

export function rewriter(table: Rewrites): (messages: object) => void {
  return function rewrite(messages: object): void {
    const record = messages as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (typeof value === 'string') {
        let text = value;
        for (const [from, to] of table) text = text.replaceAll(from, to);
        record[key] = text;
      } else if (typeof value === 'object' && value !== null) {
        rewrite(value);
      }
    }
  };
}

/** NOTE: WKWebView と WebKitGTK には既定のメニューを止める設定が無い。 */
export function suppressNativeContextMenu(): void {
  if (import.meta.env.DEV) return;
  document.addEventListener('contextmenu', (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
  });
}
