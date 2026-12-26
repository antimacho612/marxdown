export function splitPath(path: string): { dir: string; name: string } {
  const index = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  if (index < 0) return { dir: '', name: path };
  return { dir: path.slice(0, index), name: path.slice(index + 1) };
}

export function dirOf(path: string): string {
  const { dir } = splitPath(path);
  // NOTE: `C:` はドライブのルートではなく、C ドライブのカレントディレクトリを指す。
  if (/^[a-z]:$/i.test(dir)) return path.slice(0, dir.length + 1);
  if (dir === '' && /^[\\/]/.test(path)) return path.charAt(0);
  return dir;
}

/**
 * NOTE: `..` は解決しない。
 * Rust 側の解決結果と食い違うと、スコープ検証を通過する経路ができる（N-SEC-05）。
 */
export function joinPath(baseDir: string, relative: string): string {
  if (baseDir === '' || isAbsolutePath(relative)) return relative;

  const separator = baseDir.includes('\\') ? '\\' : '/';
  const trimmed = baseDir.replace(/[\\/]+$/, '');
  return `${trimmed}${separator}${relative.replace(/^[\\/]+/, '')}`;
}

/** 先頭の `/` は絶対パスとして扱う。 */
export function isAbsolutePath(path: string): boolean {
  return /^[a-z]:[\\/]/i.test(path) || path.startsWith('/') || path.startsWith('\\');
}

/** NOTE: Windows のパスは大文字と小文字を区別しない（`src-tauri/src/fsops.rs` の `relocate` と同じ規則）。 */
export function relocatePath(path: string, from: string, to: string): string | null {
  const insensitive = /^[a-z]:[\\/]/i.test(from) || from.startsWith('\\\\');
  const same = (a: string, b: string): boolean => (insensitive ? a.toLowerCase() === b.toLowerCase() : a === b);

  if (same(path, from)) return to;
  const base = from.replace(/[\\/]+$/, '');
  const separator = path.charAt(base.length);
  if ((separator !== '\\' && separator !== '/') || !same(path.slice(0, base.length), base)) return null;
  return to + path.slice(base.length);
}

/** `src-tauri/src/dir.rs` へも渡す。 */
export const MARKDOWN_EXTENSIONS = ['md', 'markdown', 'mdown', 'mkd'];

const MARKDOWN_PATTERN = new RegExp(`\\.(?:${MARKDOWN_EXTENSIONS.join('|')})$`, 'i');

export function isMarkdownPath(path: string): boolean {
  const bare = path.replace(/[?#].*$/, '');
  return MARKDOWN_PATTERN.test(bare);
}
