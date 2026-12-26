/** 確定の前に理由を表示するため、`src-tauri/src/fsops.rs` の規則をここにも持つ。 */

export type NameProblem = 'empty' | 'chars' | 'reserved' | 'trailing' | 'dots' | 'tooLong' | 'exists';

const FORBIDDEN = /[\\/:*?"<>|]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

function hasControl(name: string): boolean {
  return [...name].some((char) => (char.codePointAt(0) ?? 0) < 0x20);
}

export function nameProblem(name: string, siblings: readonly string[], self: string | null = null): NameProblem | null {
  if (name === '') return 'empty';
  if (name === '.' || name === '..') return 'dots';
  if (FORBIDDEN.test(name) || hasControl(name)) return 'chars';
  if (name.endsWith('.') || name.endsWith(' ')) return 'trailing';
  if (RESERVED.test(name.split('.', 1)[0]?.trimEnd() ?? '')) return 'reserved';
  if (name.length > 255) return 'tooLong';

  const lower = name.toLowerCase();
  const clash = siblings.some((sibling) => sibling.toLowerCase() === lower && sibling !== self);
  return clash ? 'exists' : null;
}

export function withDefaultExtension(name: string): string {
  return name.lastIndexOf('.') > 0 || name.startsWith('.') ? name : `${name}.md`;
}

export function stemRange(name: string, dir: boolean): [number, number] {
  const dot = name.lastIndexOf('.');
  return dir || dot <= 0 ? [0, name.length] : [0, dot];
}
