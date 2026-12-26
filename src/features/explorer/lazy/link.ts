import { splitPath } from '@/lib/path';

const IMAGE = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const MARKDOWN = /\.(?:md|markdown|mdown|mkd)$/i;

function segments(path: string): string[] {
  return path.split(/[\\/]/).filter((segment, index) => index === 0 || segment !== '');
}

function isWindowsPath(path: string): boolean {
  return /^[a-z]:[\\/]/i.test(path) || path.startsWith('\\\\');
}

export function relativeTo(fromDir: string, target: string): string {
  const from = segments(fromDir);
  const to = segments(target);
  const fold = isWindowsPath(target) ? (s: string): string => s.toLowerCase() : (s: string): string => s;

  let common = 0;
  while (common < from.length && common < to.length && fold(from[common] ?? '') === fold(to[common] ?? '')) {
    common += 1;
  }
  if (common === 0) return to.join('/');

  const parts = [...Array.from({ length: from.length - common }, () => '..'), ...to.slice(common)];
  return parts.length === 0 ? '.' : parts.join('/');
}

export function relativeToRoot(path: string, root: string): string {
  const base = root.replace(/[\\/]+$/, '');
  if (path.length <= base.length) return '.';
  return path.slice(base.length + 1);
}

/** NOTE: 空白や括弧を含むパスは、`<...>` で囲まないと CommonMark のリンクの終わりと区別できない。 */
export function markdownLink(target: string, fromDir: string): string {
  const relative = relativeTo(fromDir, target);
  const href = /[\s()<>]/.test(relative) ? `<${relative}>` : relative;
  const { name } = splitPath(target);
  const stem = name.replace(/\.[^.]+$/, '') || name;
  const label = (IMAGE.test(name) || MARKDOWN.test(name) ? stem : name).replaceAll(/[[\]]/g, '\\$&');
  return IMAGE.test(name) ? `![${label}](${href})` : `[${label}](${href})`;
}
