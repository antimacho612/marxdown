export interface Binding {
  key: string;
  /** `false` を返すと、同じキーに登録された 1 つ前のバインドへ処理を渡す。 */
  run: (event: KeyboardEvent) => boolean | void;
}

const registry = new Map<string, Binding[]>();
let listening = false;

export function bindKeys(bindings: Binding[]): () => void {
  for (const binding of bindings) {
    const key = canonicalCombo(binding.key);
    const list = registry.get(key) ?? [];
    list.push(binding);
    registry.set(key, list);
  }
  install();

  return () => {
    for (const binding of bindings) {
      const key = canonicalCombo(binding.key);
      const list = registry.get(key);
      if (!list) continue;
      const index = list.indexOf(binding);
      if (index >= 0) list.splice(index, 1);
      if (list.length === 0) registry.delete(key);
    }
  };
}

function install(): void {
  if (listening) return;
  listening = true;
  globalThis.addEventListener('keydown', dispatch);
}

function dispatch(event: KeyboardEvent): void {
  // NOTE: IME の変換中のキーは処理しない。
  if (event.isComposing) return;

  const list = registry.get(comboOf(event));
  if (!list) return;

  for (let i = list.length - 1; i >= 0; i--) {
    const binding = list[i];
    if (!binding) continue;
    if (binding.run(event) === false) continue;
    event.preventDefault();
    return;
  }
}

export interface KeyProfile {
  combo(event: KeyboardEvent): string;
  split(shortcut: string): string[];
}

const ARROWS: Readonly<Record<string, string>> = { ArrowLeft: '←', ArrowRight: '→' };

let profile: KeyProfile | undefined;

export function setKeyProfile(next: KeyProfile | undefined): void {
  profile = next;
}

export function comboOf(event: KeyboardEvent): string {
  if (profile) return profile.combo(event);
  const key = canonicalKey(event.key);
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  // `Ctrl+=` と `Ctrl+Shift+=` は、どちらも拡大として扱う。
  if (event.shiftKey && key !== '=') parts.push('Shift');
  if (event.altKey) parts.push('Alt');
  parts.push(key);
  return parts.join('+');
}

function canonicalCombo(combo: string): string {
  const parts = combo.split('+');
  const key = parts.pop() ?? '';
  return [...parts, canonicalKey(key)].join('+');
}

export function canonicalKey(key: string): string {
  if (key === '+') return '=';
  if (key.length === 1) return key.toUpperCase();
  return key;
}

export function resetShortcuts(): void {
  registry.clear();
}

export function splitShortcutKeys(shortcut: string): string[] {
  const keys = profile ? profile.split(shortcut) : shortcut.split('+');
  return keys.map((key) => ARROWS[key] ?? key);
}

export function formatShortcut(shortcut: string): string {
  return splitShortcutKeys(shortcut).join('+');
}
