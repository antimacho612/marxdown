import { getPlatform, type CoreError } from '@/platform';

import { lightTokens } from './css';

const HOST_ID = 'mx-print';

/** ページをまたぐと読めない画像・図・数式は分割させない。 */
const PRINT_CSS = `
@media screen {
  #${HOST_ID} { display: none !important; }
}
@media print {
  html, body { display: block !important; height: auto !important; overflow: visible !important; background: var(--mx-color-bg) !important; }
  body > :not(#${HOST_ID}) { display: none !important; }
  #${HOST_ID} { height: auto; overflow: visible; padding: 0; }
  #${HOST_ID} :is(img, svg, .mx-math) { break-inside: avoid; }
  #${HOST_ID} :is(h1, h2, h3, h4, h5, h6) { break-after: avoid; }
}
`;

let pendingCleanup: (() => void) | null = null;

/**
 * 保存先のパスを返す。
 * 取り消された場合と、印刷ダイアログで代用する環境（macOS / dev:web）では `null` を返す。
 */
export async function printToPdf(
  body: HTMLElement,
  surface: HTMLElement,
  suggested: string | null,
): Promise<string | null> {
  pendingCleanup?.();
  pendingCleanup = null;

  const host = document.createElement('div');
  host.id = HOST_ID;
  for (const attribute of surface.attributes) {
    if (attribute.name === 'id' || attribute.name === 'style' || attribute.name === 'data-mx-theme') continue;
    host.setAttribute(attribute.name, attribute.value);
  }
  for (const [name, value] of lightTokens()) host.style.setProperty(name, value);
  host.style.setProperty('--mx-zoom', '1');
  host.append(...body.childNodes);

  const style = document.createElement('style');
  style.textContent = PRINT_CSS;
  document.head.append(style);
  document.body.append(host);

  const cleanup = (): void => {
    host.remove();
    style.remove();
  };
  let printing = false;
  try {
    // 読み込み途中の画像は空白で印刷される。
    await Promise.all([...host.querySelectorAll('img')].map((img) => settle(img)));
    try {
      return await getPlatform().files.exportPdf(suggested);
    } catch (e) {
      if (!isUnsupported(e)) throw e;
      // NOTE: macOS の印刷ダイアログは閉じるのを待たずに戻るため、次の書き出しまで残す。
      printing = true;
      pendingCleanup = cleanup;
      await getPlatform().files.printDialog();
      return null;
    }
  } finally {
    if (!printing) cleanup();
  }
}

async function settle(img: HTMLImageElement): Promise<void> {
  try {
    await img.decode();
  } catch {
    // デコードできない画像は、読み込めないまま印刷する。
  }
}

function isUnsupported(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as Partial<CoreError>).kind === 'invalid-argument';
}
