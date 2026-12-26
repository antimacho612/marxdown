// `tests/needs-rust.test.ts` から型付きで読むための宣言。実装は `needs-rust.mjs`。

export function needsRust(paths: readonly string[]): boolean;
