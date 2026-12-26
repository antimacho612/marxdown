import DOMPurify, { type Config } from 'dompurify';

import { formatSrcset, parseSrcset } from '@/lib/srcset';

/** 接頭辞の無い相対パス（`img/a.png`）を通すため、スキームの有無で判定する。 */
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

const ALLOWED_SCHEMES = new Set(['http', 'https', 'mailto', 'tel', 'asset', 'blob']);

export function isAllowedUri(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return true;
  if (trimmed.startsWith('#')) return true;

  const match = SCHEME.exec(trimmed);
  if (!match?.[1]) return true;

  const scheme = match[1].toLowerCase();

  // NOTE: Windows のドライブレターはスキームと同じ形になる。
  if (scheme.length === 1 && /^[a-z]:[\\/]/i.test(trimmed)) return true;

  // NOTE: `data:text/html` を通さないため、画像だけに限る。
  if (scheme === 'data') return /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);/i.test(trimmed);

  return ALLOWED_SCHEMES.has(scheme);
}

function filterSrcset(value: string): string {
  return formatSrcset(parseSrcset(value).filter((candidate) => isAllowedUri(candidate.url)));
}

let configured = false;

function configure(): void {
  if (configured) return;
  configured = true;

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!(node instanceof Element)) return;

    // NOTE: DOMPurify の既定が変わっても影響を受けないよう、二重に判定する。
    for (const attr of ['href', 'src'] as const) {
      const value = node.getAttribute(attr);
      if (value === null) continue;
      if (!isAllowedUri(value)) {
        node.removeAttribute(attr);
        node.setAttribute('data-mx-blocked', attr);
      }
    }

    const srcset = node.getAttribute('srcset');
    if (srcset !== null) {
      const filtered = filterSrcset(srcset);
      if (filtered === '') {
        node.removeAttribute('srcset');
        node.setAttribute('data-mx-blocked', 'srcset');
      } else if (filtered !== srcset) {
        node.setAttribute('srcset', filtered);
      }
    }

    if (node.tagName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('rel', 'noopener noreferrer');
      node.removeAttribute('target');
    }
  });
}

const CONFIG: Config = {
  // NOTE: `button` 以降は、本文に操作できる部品を置かないために加えている。
  // `<style>` は `scopeStyles` で範囲を限定する（issue #161）。
  FORBID_TAGS: [
    'script',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'button',
    'textarea',
    'select',
    'base',
    'meta',
    'link',
  ],
  FORBID_ATTR: ['style', 'formaction', 'ping'],
  ALLOW_DATA_ATTR: true,
  ALLOW_ARIA_ATTR: true,
  USE_PROFILES: { html: true, svg: true, svgFilters: true },
  KEEP_CONTENT: true,
  // NOTE: `<style>` が本文の先頭にあると、解析で `<head>` へ移されて失われる。
  FORCE_BODY: true,
};

/** `index.html` のプレビューの要素と一致させる。 */
const PREVIEW_SELECTOR = '#mx-preview';

/** NOTE: `<style>` の規則は DOM 上の位置に関係なく文書全体に適用されるため、`@scope` で範囲を限定する。 */
function scopeStyles(html: string): string {
  if (!html.includes('<style')) return html;

  const template = document.createElement('template');
  template.innerHTML = html;

  const styles = template.content.querySelectorAll('style');
  if (styles.length === 0) return html;

  for (const style of styles) {
    const scoped = confine(style.textContent ?? '');
    if (scoped === null) {
      style.remove();
    } else {
      style.textContent = scoped;
    }
  }

  // eslint-disable-next-line unicorn/prefer-dom-node-html-methods -- getHTML() は本稿執筆時点で jsdom が未実装で、dom.test.ts が動かなくなる
  return template.innerHTML;
}

/** NOTE: 字句解析では範囲外へ出る記述を検出しきれないため、ブラウザが解釈した規則の数と種類で判定する。 */
function confine(css: string): string | null {
  const wrapped = `@scope (${PREVIEW_SELECTOR}) {\n${css}\n}`;

  const probe = document.createElement('style');
  probe.textContent = wrapped;
  document.head.append(probe);
  try {
    const rules = probe.sheet?.cssRules;
    if (!rules || rules.length !== 1) return null;

    const rule = rules[0];
    return rule instanceof CSSScopeRule && rule.start === PREVIEW_SELECTOR ? wrapped : null;
  } catch {
    return null;
  } finally {
    probe.remove();
  }
}

export function sanitize(html: string): string {
  configure();
  return scopeStyles(DOMPurify.sanitize(html, CONFIG));
}

/**
 * NOTE: `foreignObject` は mXSS の経路になるため許可しない。
 * ラベルは Mermaid の `htmlLabels: false` で `<text>` に出力させる。
 */
export function sanitizeSvg(svg: string): string {
  configure();
  return DOMPurify.sanitize(svg, {
    ...CONFIG,
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_ATTR: ['formaction', 'ping'],
  });
}

/**
 * NOTE: KaTeX は文字の位置を `style` で表すため、`style` を許可する。
 * 文書側から `style` を書く記法は `trust: false` で無効にしている。
 * `mathMl` を外すと、支援技術が読む MathML が除去される。
 */
export function sanitizeMath(html: string): string {
  configure();
  return DOMPurify.sanitize(html, {
    ...CONFIG,
    USE_PROFILES: { html: true, mathMl: true, svg: true, svgFilters: true },
    FORBID_ATTR: ['formaction', 'ping'],
  });
}

/**
 * NOTE: Marp は背景やページ番号を `style` 属性で表すため、`style` を許可する。
 * `style` の中の `url()` は、呼び出し側が `isAllowedUri` で検証する。
 */
export function sanitizeMarp(html: string): string {
  configure();
  return DOMPurify.sanitize(html, {
    ...CONFIG,
    FORBID_TAGS: [...(CONFIG.FORBID_TAGS ?? []), 'style'],
    FORBID_ATTR: ['formaction', 'ping'],
  });
}
