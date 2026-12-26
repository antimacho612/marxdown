/**
 * 本文の表示を遅らせないよう、読み始めるのに不要な処理をアイドル時に行う。
 * 段階的描画では 2 回呼ばれる。
 */
import { t } from '@/i18n';
import { processInIdle } from '@/lib/idle';
import { dirOf } from '@/lib/path';
import { formatSrcset, parseSrcset } from '@/lib/srcset';
import { getPlatform, type CoreError } from '@/platform';

import { releaseMarp } from './marp';
import { observeTables, releaseTables } from './table';

const DONE = 'mxEnhanced';

export interface EnhanceOptions {
  baseDir: string;
}

export function enhance(container: HTMLElement, options: EnhanceOptions): void {
  // 後に回すと、読み始めてから表の見た目が変わる。
  observeTables(container);
  void enhanceCodeBlocks(container);
  void enhanceImages(container, options.baseDir);
  void enhanceMath(container);
  void enhanceMermaid(container);
}

/** NOTE: 描画のたびに呼ぶとキャッシュが空になり、Split の編集中に全図が再描画される。 */
export function releasePreviewResources(): void {
  disposeMermaid?.();
  disposeMermaid = null;
  releaseTables();
  releaseMarp();
}

/** `main` から Mermaid を静的に参照しないよう、関数だけを保持する。 */
let disposeMermaid: (() => void) | null = null;

async function enhanceMermaid(container: HTMLElement): Promise<void> {
  if (container.querySelector('.mx-mermaid') === null) return;

  const { observeMermaid, disposeMermaid: dispose } = await import('./lazy/mermaid');
  disposeMermaid = dispose;

  if (!container.isConnected) return;
  observeMermaid(container);
}

async function enhanceMath(container: HTMLElement): Promise<void> {
  const targets = [...container.querySelectorAll<HTMLElement>('.mx-math')].filter((el) => !(DONE in el.dataset));
  if (targets.length === 0) return;

  for (const element of targets) element.dataset[DONE] = '';

  const { renderMath } = await import('./lazy/math');

  await processInIdle(targets, (element) => {
    // 処理の途中で別の文書が開かれると、要素は DOM から外れている。
    if (!element.isConnected) return;
    renderMath(element);
  });
}

async function enhanceCodeBlocks(container: HTMLElement): Promise<void> {
  const blocks = [...container.querySelectorAll<HTMLElement>('pre > code')].filter(
    (code) => !(DONE in (code.parentElement?.dataset ?? {})),
  );
  if (blocks.length === 0) return;

  for (const code of blocks) {
    const pre = code.parentElement;
    if (pre) {
      pre.dataset[DONE] = '';
      addCopyButton(pre, code);
    }
  }

  const { highlightElement, languageOf } = await import('./lazy/highlight');
  const targets = blocks.filter((code) => languageOf(code) !== null);

  await processInIdle(targets, (code) => {
    // 処理の途中で別の文書が開かれると、要素は DOM から外れている。
    if (!code.isConnected) return;
    void highlightElement(code);
  });
}

function addCopyButton(pre: HTMLElement, code: HTMLElement): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mx-copy';
  button.textContent = t.preview.copy;
  button.setAttribute('aria-label', t.preview.copyLabel);

  button.addEventListener('click', () => {
    void copy(code.textContent ?? '').then((ok) => {
      button.textContent = ok ? t.preview.copied : t.preview.copyFailed;
      button.dataset['mxState'] = ok ? 'ok' : 'error';
      setTimeout(() => {
        button.textContent = t.preview.copy;
        delete button.dataset['mxState'];
      }, COPY_FEEDBACK_MS);
      return ok;
    });
  });

  pre.append(button);
}

const COPY_FEEDBACK_MS = 1200;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 権限が無い場合やセキュアコンテキストでない場合に失敗する。
    return false;
  }
}

const READY = /^(?:https?:|data:|asset:|blob:)/i;

async function enhanceImages(container: HTMLElement, baseDir: string): Promise<void> {
  const images = [...container.querySelectorAll<HTMLImageElement>('img[src]')].filter((img) => !(DONE in img.dataset));
  const sources = [...container.querySelectorAll<HTMLSourceElement>('picture > source[srcset]')].filter(
    (source) => !(DONE in source.dataset),
  );
  if (images.length === 0 && sources.length === 0) return;

  for (const img of images) img.dataset[DONE] = '';
  for (const source of sources) source.dataset[DONE] = '';

  const localImages = images.filter((img) => !READY.test(img.getAttribute('src') ?? ''));
  const localSources = sources.filter((source) =>
    parseSrcset(source.getAttribute('srcset') ?? '').some((candidate) => !READY.test(candidate.url)),
  );
  if ((localImages.length === 0 && localSources.length === 0) || baseDir === '') return;

  await processInIdle(localImages, (img) => {
    const href = img.getAttribute('src') ?? '';
    void resolveImage(img, href, baseDir);
  });

  await processInIdle(localSources, (source) => {
    void resolveSource(source, baseDir);
  });
}

async function resolveImage(img: HTMLImageElement, href: string, baseDir: string): Promise<void> {
  try {
    img.src = await getPlatform().files.resolveAsset(href, baseDir);
  } catch (e) {
    img.replaceWith(blockedPlaceholder(img, href, baseDir, coreError(e)));
  }
}

async function resolveSource(source: HTMLSourceElement, baseDir: string): Promise<void> {
  const candidates = parseSrcset(source.getAttribute('srcset') ?? '');
  const platform = getPlatform();

  const resolved = await Promise.all(
    candidates.map(async (candidate) => {
      if (READY.test(candidate.url)) return candidate;
      try {
        return { ...candidate, url: await platform.files.resolveAsset(candidate.url, baseDir) };
      } catch {
        return null;
      }
    }),
  );

  const remaining = resolved.filter((candidate) => candidate !== null);
  if (remaining.length === 0) source.remove();
  else source.setAttribute('srcset', formatSrcset(remaining));
}

function coreError(e: unknown): CoreError | null {
  return typeof e === 'object' && e !== null && 'kind' in e ? (e as CoreError) : null;
}

/** NOTE: 何を許可するのか判断できるよう、文書の文字列ではなく symlink を解決した後のパスを表示する（ADR-0006）。 */
function blockedPlaceholder(
  img: HTMLImageElement,
  href: string,
  baseDir: string,
  error: CoreError | null,
): HTMLElement {
  const outOfScope = error?.kind === 'out-of-scope';
  const real = error?.path ?? href;

  const box = document.createElement('span');
  box.className = 'mx-image-blocked';
  box.dataset['mxReason'] = outOfScope ? 'out-of-scope' : 'missing';
  box.dataset['mxHref'] = href;
  box.dataset['mxBase'] = baseDir;
  box.dataset['mxAlt'] = img.alt;

  const label = document.createElement('span');
  label.className = 'mx-image-blocked__reason';
  label.textContent = outOfScope ? t.preview.imageOutOfScope : t.preview.imageMissing;

  const path = document.createElement('code');
  path.className = 'mx-image-blocked__path';
  // NOTE: HTML として解釈されないよう `textContent` で設定する。
  path.textContent = real;

  box.append(label, path);
  if (outOfScope) box.append(allowButton(box, href, baseDir, real, label));
  return box;
}

function allowButton(
  box: HTMLElement,
  href: string,
  baseDir: string,
  real: string,
  label: HTMLElement,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mx-image-blocked__allow';
  button.textContent = t.preview.imageAllow;
  button.title = t.preview.imageAllowHint(dirOf(real));

  button.addEventListener('click', () => {
    void (async () => {
      try {
        restoreImage(box, await getPlatform().files.allowImageDir(href, baseDir));
        void retryBlocked();
      } catch {
        label.textContent = t.preview.imageAllowFailed;
      }
    })();
  });

  return button;
}

function restoreImage(box: HTMLElement, src: string): void {
  const img = document.createElement('img');
  img.src = src;
  img.alt = box.dataset['mxAlt'] ?? '';
  img.dataset[DONE] = '';
  box.replaceWith(img);
}

async function retryBlocked(): Promise<void> {
  const boxes = [...document.querySelectorAll<HTMLElement>('.mx-image-blocked[data-mx-reason="out-of-scope"]')];
  await processInIdle(boxes, (box) => {
    const href = box.dataset['mxHref'];
    const baseDir = box.dataset['mxBase'];
    if (href === undefined || baseDir === undefined) return;

    void getPlatform()
      .files.resolveAsset(href, baseDir)
      .then((src) => restoreImage(box, src))
      .catch(() => {});
  });
}
