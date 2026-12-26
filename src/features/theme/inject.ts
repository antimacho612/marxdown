/** 本文を描く前に `themes/` の配色を適用できるよう、カタログと分けて `main` に置く（ADR-0014）。 */

export type Surface = 'preview' | 'editor';

/** NOTE: 同じ属性名にすると、エディター用の規則が `#mx-preview` にも一致する（ADR-0014 §3.3）。 */
const ATTRIBUTES: Record<Surface, string> = {
  preview: 'data-mx-theme',
  editor: 'data-mx-editor-theme',
};

const STYLE_IDS: Record<Surface, string> = {
  preview: 'mx-preview-theme',
  editor: 'mx-editor-theme',
};

export type ApplyResult = 'applied' | 'default' | 'unknown' | 'rejected';

export function injectTheme(surface: Surface, id: string, declarations: string): ApplyResult {
  const style = styleElement(surface);
  const selector = `[${ATTRIBUTES[surface]}='${id}']`;

  style.textContent = `${selector} {\n${declarations}\n}\n`;
  if (contained(style.sheet, selector)) return 'applied';

  style.textContent = '';
  return 'rejected';
}

export function clearTheme(surface: Surface): void {
  styleElement(surface).textContent = '';
}

/** NOTE: カスケードの前提として、`tokens.css` より後に置く（ADR-0013 §3.6）。 */
function styleElement(surface: Surface): HTMLStyleElement {
  const id = STYLE_IDS[surface];
  const existing = document.querySelector<HTMLStyleElement>(`style#${id}`);
  if (existing) return existing;

  const style = document.createElement('style');
  style.id = id;
  document.head.append(style);
  return style;
}

/** 字句解析では面の外へ出る記述を検出しきれないため、ブラウザが解釈した規則が 1 つで、セレクタが一致することを確かめる（ADR-0006）。 */
function contained(sheet: CSSStyleSheet | null, selector: string): boolean {
  if (!sheet) return false;

  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return false;
  }

  if (rules.length !== 1) return false;

  const rule = rules[0];
  if (!(rule instanceof CSSStyleRule)) return false;

  return rule.selectorText.replaceAll('"', "'") === selector;
}
