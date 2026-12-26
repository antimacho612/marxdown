/**
 * PR の差分から、Rust の検査が要るかを決める（CI 用）。
 * Rust に影響しないと分かっているパスだけを列挙し、それ以外が 1 つでもあるか、差分を取得できなければ検査する。
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UNRELATED_TO_RUST = [
  /^(?:assets|bench|docs|e2e|marketing|release-notes|scripts|site|src(?!\/platform\/(?:bindings|settings-table)\.ts$)|tests)\//,
  /^\.(?:storybook|vscode|claude)\//,
  /^\.github\/(?:ISSUE_TEMPLATE\/|pull_request_template\.md$)/,
  /^[^/]+\.md$/,
  /^(?:eslint|svelte|vite|vitest)\.config\.[jt]s$/,
  /^tsconfig[^/]*\.json$/,
  /^(?:index\.html|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.size-limit\.json|\.prettierrc\.json|\.prettierignore)$/,
];

/**
 * 変更されたパス（ルートからの相対）に、Rust の検査が要るかを返す。空のときは差分の取得の失敗とみなし、true を返す。
 * @param {readonly string[]} paths
 * @returns {boolean}
 */
export function needsRust(paths) {
  return paths.length === 0 || paths.some((path) => UNRELATED_TO_RUST.every((pattern) => !pattern.test(path)));
}

function changedPaths() {
  try {
    // PR の checkout は base へのマージコミットで、1 つ目の親が base になる。
    return execFileSync('git', ['diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD'], { encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
  } catch (error) {
    console.warn('差分を取得できないため、Rust の検査を省かない。', error);
    return [];
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { GITHUB_EVENT_NAME, GITHUB_BASE_REF, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  const canSkip = GITHUB_EVENT_NAME === 'pull_request' && GITHUB_BASE_REF !== 'main';
  const result = !canSkip || needsRust(changedPaths());
  const message = result ? 'Rust の検査を行う。' : 'Rust に影響しない差分のため、Rust の検査を省いた。';
  console.log(result ? message : `::notice::${message}`);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `rust=${String(result)}\n`);
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${message}\n`);
}
