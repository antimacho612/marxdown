import { globSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { needsRust } from '../scripts/needs-rust.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** PR の時点では作られておらず、`cargo clippy` と `cargo test` は無くても通る。 */
const BUILD_OUTPUT = 'dist';

function outsidePaths(): string[] {
  const files = globSync('src-tauri/{*.json,*.toml,build.rs,src/**/*.rs,tests/**/*.rs,capabilities/*.json}', {
    cwd: ROOT,
  });
  return files
    .map((file) => file.replaceAll('\\', '/'))
    .flatMap((file) => {
      const text = readFileSync(join(ROOT, file), 'utf8');
      const base = posix.dirname(file);
      const references = file.endsWith('.rs')
        ? text.matchAll(/(?:include(?:_str|_bytes|_dir)?!\s*\(\s*|#\[path\s*=\s*|\.join\(\s*)"(\.\.\/[^"]+)"/g)
        : text.matchAll(/"(\.\.\/[^"]+)"/g);
      return Array.from(references, ([, path]) => posix.join(base, path ?? ''));
    })
    .filter((path) => !path.startsWith('src-tauri/') && path !== BUILD_OUTPUT);
}

describe('needsRust', () => {
  it.each([
    [['src/main.ts', 'README.md', 'pnpm-lock.yaml'], false],
    [['site/src/a.ts', 'tests/setup.ts'], false],
    [['src/main.ts', 'src-tauri/src/lib.rs'], true],
    [['src-tauri/README.md'], true],
    [['.github/workflows/ci.yml'], true],
    [['rust-toolchain.toml'], true],
    [['unknown/file.txt'], true],
    [[], true],
  ])('%j → %s', (paths, expected) => {
    expect(needsRust(paths)).toBe(expected);
  });

  it.each(['src/platform/bindings.ts', 'src/platform/settings-table.ts'])(
    '生成した %s だけの変更でも Rust の検査を行う',
    (path) => {
      expect(needsRust([path])).toBe(true);
    },
  );

  it('src-tauri が参照する外側のファイルは、変更すると Rust の検査を行う', () => {
    const paths = outsidePaths();

    expect(paths).toContain('package.json');
    expect(paths.filter((path) => !needsRust([path]))).toEqual([]);
  });
});
