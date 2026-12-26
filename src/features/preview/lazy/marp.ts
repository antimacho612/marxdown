/**
 * NOTE: marp-core の出力は信頼できない入力として扱う。
 * サニタイザに `<foreignObject>` を許可しないため、枠はこちらで作り直す（ADR-0023 §3.3）。
 */
import { loadMarpMessages, tMarp } from '@/i18n/marp';
import { PREVIEW_SELECTOR } from '@/lib/preview-element';
import type { MarpRender } from '@/markdown/protocol';
import { isAllowedUri, sanitizeMarp } from '@/markdown/sanitize';
import { getPlatform } from '@/platform';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SCOPE = PREVIEW_SELECTOR;

const VIEW_BOX = /^0 0 \d+(?:\.\d+)? \d+(?:\.\d+)?$/;
const LENGTH = /^\d+(?:\.\d+)?%?$/;
const FRAME_ATTRIBUTES = ['width', 'height', 'x', 'y'] as const;
const LAYER_ATTRIBUTE = 'data-marpit-advanced-background';
const LAYERS = new Set(['background', 'content', 'pseudo']);

const CSS_URL = /url\("((?:[^"\\]|\\.)*)"\)/g;
const READY = /^(?:https?:|data:|asset:|blob:)/i;

const LAYOUT = `
${SCOPE} .mx-marp {
  display: flex;
  flex-direction: column;
  gap: var(--mx-space-6);
  max-width: var(--mx-content-width);
  margin-inline: auto;
}
${SCOPE} .mx-marp > svg {
  display: block;
  width: 100%;
  height: auto;
  box-shadow: 0 1px 4px oklch(0 0 0 / 0.3);
}
${SCOPE} .mx-marp :where(section, section :not(.mx-math, .mx-math *)) {
  all: revert;
}
${SCOPE} .mx-marp .mx-copy {
  display: none;
}
`;

/** 打鍵のたびに描画するため、CSS が変わらなければ判定を省く。 */
let nested: { css: string; result: string | null } | null = null;

const resolved = new Map<string, Promise<string | null>>();

export const ready = loadMarpMessages();

export interface MountResult {
  notice: string | null;
}

export function mountMarp(container: HTMLElement, marp: MarpRender, baseDir: string): MountResult {
  const deck = document.createElement('div');
  // NOTE: テーマの CSS のセレクタは `div.marpit > svg > foreignObject > section` の形である。
  deck.className = 'marpit mx-marp';
  for (const html of marp.slides) {
    const svg = rebuildSlide(html);
    if (svg) deck.append(svg);
  }

  const theme = nest(marp.css);
  const style = document.createElement('style');
  style.textContent = LAYOUT + (theme ?? '');
  container.append(style, deck);

  void resolveBackgrounds(deck, baseDir);
  return { notice: theme === null ? tMarp.styleRejected : themeNotice(marp.themeProblems ?? []) };
}

function themeNotice(problems: NonNullable<MarpRender['themeProblems']>): string | null {
  const first = problems[0];
  return first ? tMarp.themeFailed(tMarp.themeProblem[first.kind], first.path, problems.length - 1) : null;
}

export function disposeMarp(): void {
  nested = null;
  resolved.clear();
}

function rebuildSlide(html: string): SVGSVGElement | null {
  const template = document.createElement('template');
  template.innerHTML = html;
  const source = template.content.firstElementChild;
  if (source?.namespaceURI !== SVG_NS || source.localName !== 'svg') return null;

  const viewBox = source.getAttribute('viewBox') ?? '';
  if (!VIEW_BOX.test(viewBox)) return null;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('data-marpit-svg', '');

  for (const frame of source.children) {
    if (frame.localName !== 'foreignObject') continue;
    const section = frame.querySelector(':scope > section');
    if (!section) continue;

    const clean = document.createElement('template');
    clean.innerHTML = sanitizeMarp(section.outerHTML);
    const sanitized = clean.content.firstElementChild;
    if (sanitized?.localName !== 'section') continue;
    // NOTE: Chromium は `<template>` の中の `style` を CSSOM として解釈しないため、検証の前に本文の document へ移す。
    const slide = document.adoptNode(sanitized);
    if (!(slide instanceof HTMLElement)) continue;
    checkStyleUrls(slide);

    const foreignObject = document.createElementNS(SVG_NS, 'foreignObject');
    for (const name of FRAME_ATTRIBUTES) {
      const value = frame.getAttribute(name);
      if (value !== null && LENGTH.test(value)) foreignObject.setAttribute(name, value);
    }
    const layer = frame.getAttribute(LAYER_ATTRIBUTE);
    if (layer !== null && LAYERS.has(layer)) foreignObject.setAttribute(LAYER_ATTRIBUTE, layer);
    // NOTE: 分割背景とページ番号の `<section>` は、本文の後ろに同じ行番号で並ぶ。
    if (layer === 'background' || layer === 'pseudo') slide.removeAttribute('data-line');

    foreignObject.append(slide);
    svg.append(foreignObject);
  }

  return svg.childElementCount > 0 ? svg : null;
}

/** NOTE: 背景画像は `style` の `url()` として出力され、`<img>` の検証を通らない。 */
function checkStyleUrls(root: HTMLElement): void {
  for (const element of [root, ...root.querySelectorAll<HTMLElement>('[style]')]) {
    const { style } = element;
    for (const property of style) {
      const value = style.getPropertyValue(property);
      if (!value.includes('url(')) continue;
      const checked = value.replaceAll(CSS_URL, (whole, raw: string) =>
        isAllowedUri(unescapeCss(raw)) ? whole : 'none',
      );
      if (checked !== value) style.setProperty(property, checked, style.getPropertyPriority(property));
    }
    // NOTE: 解釈できない宣言は CSSOM に現れず属性の文字列にだけ残るため、検証した結果で書き直す。
    if (/url\(/i.test(element.getAttribute('style') ?? '')) element.setAttribute('style', style.cssText);
  }
}

async function resolveBackgrounds(deck: HTMLElement, baseDir: string): Promise<void> {
  const targets = [...deck.querySelectorAll<HTMLElement>('[style*="url("]')];
  await Promise.all(
    targets.map(async (element) => {
      const { style } = element;
      for (const property of style) {
        const value = style.getPropertyValue(property);
        const hrefs = Array.from(value.matchAll(CSS_URL), (match) => unescapeCss(match[1] ?? ''));
        const local = hrefs.filter((href) => !READY.test(href));
        if (local.length === 0) continue;

        const urls = new Map(
          // eslint-disable-next-line no-await-in-loop -- url() を持つ性質は 1 要素に通常 1 つだけである
          await Promise.all(local.map(async (href) => [href, await resolve(href, baseDir)] as const)),
        );
        if (!element.isConnected) return;

        const next = value.replaceAll(CSS_URL, (whole, raw: string) => {
          const href = unescapeCss(raw);
          if (!urls.has(href)) return whole;
          const url = urls.get(href);
          return url ? `url(${JSON.stringify(url)})` : 'none';
        });
        style.setProperty(property, next, style.getPropertyPriority(property));
      }
    }),
  );
}

function resolve(href: string, baseDir: string): Promise<string | null> {
  if (baseDir === '') return Promise.resolve(null);
  const key = `${baseDir}\n${href}`;
  let pending = resolved.get(key);
  if (!pending) {
    pending = resolveAsset(href, baseDir);
    resolved.set(key, pending);
  }
  return pending;
}

async function resolveAsset(href: string, baseDir: string): Promise<string | null> {
  try {
    return await getPlatform().files.resolveAsset(href, baseDir);
  } catch {
    return null;
  }
}

function unescapeCss(raw: string): string {
  return raw.replaceAll(/\\(.)/g, '$1');
}

/**
 * 入れ子の外へ規則が出ているときは `null` を返す。
 * NOTE: `@import` と `@charset` は入れ子の中では無効になる。
 */
function nest(css: string): string | null {
  if (nested?.css === css) return nested.result;

  const wrapped = `${SCOPE} {\n${css}\n}\n`;
  const probe = document.createElement('style');
  probe.textContent = wrapped;
  document.head.append(probe);
  let result: string | null = null;
  try {
    const rules = probe.sheet?.cssRules;
    const rule = rules?.[0];
    if (rules?.length === 1 && rule instanceof CSSStyleRule && rule.selectorText === SCOPE) result = wrapped;
  } catch {
    result = null;
  } finally {
    probe.remove();
  }

  nested = { css, result };
  return result;
}
