/**
 * NOTE: 許可リスト方式とし、どの分岐でも必ず `preventDefault()` する。
 * WebView が遷移するとアプリに戻れない（ADR-0006 / N-SEC-04）。
 */
import { t } from '@/i18n';
import { dirOf, isMarkdownPath, joinPath } from '@/lib/path';
import { getPlatform } from '@/platform';

import { safeDecode, scrollToAnchor } from './anchor';

const EXTERNAL = /^(?:https?|mailto):/i;

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** `document` がこの feature を参照するため、循環を避けて注入で受け取る。 */
export interface LinkTargets {
  currentPath: () => string;
  open: (path: string, anchor: string | undefined) => void;
  openInNewWindow: (path: string) => void;
  notify: (notice: {
    level: 'info' | 'error';
    message: string;
    actions?: { label: string; run: () => void }[];
  }) => void;
}

let targets: LinkTargets | null = null;

export function installLinkHandler(container: HTMLElement, next: LinkTargets): () => void {
  targets = next;

  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return;

    const anchor = (event.target as Element | null)?.closest('a');
    if (!anchor) return;

    const href = anchor.getAttribute('href');
    event.preventDefault();

    // NOTE: DOMPurify の既定が変わっても影響を受けないよう、ここでも判定する。
    if (href === null || href === '') return;

    handle(href, container, event.shiftKey);
  };

  container.addEventListener('click', onClick);
  return () => container.removeEventListener('click', onClick);
}

function handle(href: string, container: HTMLElement, newWindow = false): void {
  if (href.startsWith('#')) {
    scrollToAnchor(container, href.slice(1));
    return;
  }

  const scheme = SCHEME.exec(href)?.[1]?.toLowerCase();

  if (scheme !== undefined && EXTERNAL.test(href)) {
    void getPlatform().shell.openExternal(href);
    return;
  }

  const localPath = toLocalPath(href, scheme);
  if (localPath === null) return;

  const baseDir = dirOf(targets?.currentPath() ?? '');
  const resolved = joinPath(baseDir, localPath);

  if (isMarkdownPath(resolved)) {
    // NOTE: 付けたまま渡すと、Rust 側で not-found になる。
    const [path, anchor] = splitFragment(resolved);
    if (!newWindow && path === targets?.currentPath()) {
      if (anchor !== undefined) scrollToAnchor(container, anchor);
      return;
    }
    if (newWindow) targets?.openInNewWindow(path);
    else targets?.open(path, anchor);
    return;
  }

  confirmOpenExternally(resolved);
}

/** 既定アプリに渡す操作は取り消せないため、確認する。 */
function confirmOpenExternally(path: string): void {
  targets?.notify({
    level: 'info',
    message: t.link.confirmOpen(path),
    actions: [
      {
        label: t.link.open,
        run: () => {
          void getPlatform()
            .shell.openLocalFile(path)
            .catch(() => {
              targets?.notify({ level: 'error', message: t.link.outOfScope(path) });
            });
        },
      },
      {
        label: t.link.reveal,
        run: () => {
          void getPlatform().shell.revealInFileManager(path);
        },
      },
    ],
  });
}

function splitFragment(path: string): [string, string | undefined] {
  const index = path.indexOf('#');
  if (index < 0) return [path, undefined];
  return [path.slice(0, index), path.slice(index + 1)];
}

/** NOTE: `C:\...` はスキーム付きに見えるが、Windows の絶対パスである。 */
function toLocalPath(href: string, scheme: string | undefined): string | null {
  if (scheme === undefined) return href;
  if (scheme.length === 1 && /^[a-z]:[\\/]/i.test(href)) return href;

  if (scheme === 'file') {
    try {
      return safeDecode(new URL(href).pathname.replace(/^\/(?=[a-z]:)/i, ''));
    } catch {
      return null;
    }
  }

  return null;
}
