/** NOTE: 画面の `#mx-preview` は、Edit の間は古く、未描画の図も含むため複製しない。 */
import { getDocumentText, getParseOptions, getParser } from '@/features/document';
import { t } from '@/i18n';
import { sanitize } from '@/markdown/sanitize';
import { getPlatform } from '@/platform';

const READY = /^(?:https?:|data:|asset:|blob:)/i;

export interface RenderOptions {
  light: boolean;
  baseDir: string;
}

export async function render(options: RenderOptions): Promise<HTMLElement | null> {
  const parser = getParser();
  if (!parser) return null;

  const parsed = await parser.parse(getDocumentText(), getParseOptions());
  if (parsed.marp) throw new Error(t.export.marpUnsupported);
  const root = document.createElement('div');

  if (parsed.frontMatterHtml !== null) {
    const frontMatter = document.createElement('template');
    frontMatter.innerHTML = sanitize(parsed.frontMatterHtml);
    root.append(frontMatter.content);
  }
  const content = document.createElement('div');
  content.className = 'mx-content';
  const template = document.createElement('template');
  template.innerHTML = sanitize(parsed.blocks.join(''));
  content.append(template.content);
  root.append(content);

  await Promise.all([highlight(root), math(root), mermaid(root, options.light), images(root, options.baseDir)]);
  return root;
}

async function highlight(root: HTMLElement): Promise<void> {
  const blocks = [...root.querySelectorAll<HTMLElement>('pre > code')];
  if (blocks.length === 0) return;
  const { highlightElement } = await import('@/features/preview/lazy/highlight');
  await Promise.all(blocks.map((code) => highlightElement(code)));
}

async function math(root: HTMLElement): Promise<void> {
  const targets = [...root.querySelectorAll<HTMLElement>('.mx-math')];
  if (targets.length === 0) return;
  const { renderMath } = await import('@/features/preview/lazy/math');
  for (const element of targets) renderMath(element);
}

async function mermaid(root: HTMLElement, light: boolean): Promise<void> {
  if (root.querySelector('.mx-mermaid') === null) return;
  const { renderForExport } = await import('@/features/preview/lazy/mermaid');
  await renderForExport(root, light);
}

async function images(root: HTMLElement, baseDir: string): Promise<void> {
  for (const source of root.querySelectorAll('picture > source')) source.remove();

  const platform = getPlatform();
  const local = [...root.querySelectorAll<HTMLImageElement>('img[src]')].filter(
    (img) => !READY.test(img.getAttribute('src') ?? ''),
  );
  await Promise.all(
    local.map(async (img) => {
      img.removeAttribute('srcset');
      try {
        if (baseDir === '') throw new Error('基準のディレクトリが無い');
        img.src = await platform.files.resolveAsset(img.getAttribute('src') ?? '', baseDir);
      } catch {
        img.replaceWith(document.createTextNode(img.alt));
      }
    }),
  );
}
