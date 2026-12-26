import { getPlatform } from '@/platform';

import { collectCss } from './css';

/** 外部の画像は参照のまま残すため許可する。 */
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data:";

const ASSET = /^(?:asset:|https?:\/\/asset\.localhost\/)/i;

/** 画面では面の内側がスクロールするため、高さとスクロールの制約を外す。 */
const STANDALONE_CSS = `
html, body { margin: 0; height: auto; overflow: visible; }
.mx-preview { --mx-zoom: 1; height: auto; overflow: visible; padding-block-end: var(--mx-space-10); }
`;

export interface HtmlInput {
  body: HTMLElement;
  surface: HTMLElement;
  title: string;
}

export async function buildHtml(input: HtmlInput): Promise<string> {
  await inlineImages(input.body);
  const css = await collectCss(input.body.querySelector('.katex') !== null);

  const doc = document.implementation.createHTMLDocument(input.title);
  const root = doc.documentElement;
  root.lang = 'ja';
  for (const name of ['data-theme', 'style']) {
    const value = document.documentElement.getAttribute(name);
    if (value !== null) root.setAttribute(name, value);
  }

  const head = doc.head;
  // eslint-disable-next-line unicorn/text-encoding-identifier-case -- HTML の文字コード宣言の表記であって、識別子ではない
  head.prepend(meta(doc, { charset: 'utf-8' }));
  head.append(meta(doc, { name: 'viewport', content: 'width=device-width, initial-scale=1' }));
  head.append(meta(doc, { 'http-equiv': 'Content-Security-Policy', content: CSP }));
  head.append(meta(doc, { name: 'generator', content: 'Marxdown' }));
  const style = doc.createElement('style');
  style.textContent = `${css}\n${STANDALONE_CSS}\nbody { background: ${getComputedStyle(input.surface).backgroundColor}; }\n`;
  head.append(style);

  const main = doc.createElement('main');
  for (const attribute of input.surface.attributes) main.setAttribute(attribute.name, attribute.value);
  main.append(...[...input.body.childNodes].map((node) => doc.importNode(node, true)));
  doc.body.append(main);

  return `<!doctype html>\n${root.outerHTML}\n`;
}

function meta(doc: Document, attributes: Record<string, string>): HTMLMetaElement {
  const element = doc.createElement('meta');
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

async function inlineImages(body: HTMLElement): Promise<void> {
  const platform = getPlatform();
  const local = [...body.querySelectorAll<HTMLImageElement>('img[src]')].filter((img) =>
    ASSET.test(img.getAttribute('src') ?? ''),
  );
  await Promise.all(
    local.map(async (img) => {
      try {
        img.src = await platform.files.inlineImage(img.getAttribute('src') ?? '');
      } catch {
        img.replaceWith(document.createTextNode(img.alt));
      }
    }),
  );
}
