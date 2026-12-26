import './macos.css';

import { getLocale, setMessageRewrite, t } from '@/i18n';
import { runCommand, type CommandId } from '@/lib/commands';
import { bindKeys, canonicalKey, setKeyProfile } from '@/lib/shortcuts';

import { rewriter, suppressNativeContextMenu, type Rewrites } from './shared';

const ALIASES: readonly (readonly [key: string, id: CommandId])[] = [
  // NOTE: `Cmd+H` は macOS の「隠す」に割り当てられている。
  ['Ctrl+Alt+F', 'find.replace'],
  // NOTE: `Option+←` は macOS の単語単位の移動に割り当てられている。
  ['Ctrl+[', 'history.back'],
  ['Ctrl+]', 'history.forward'],
  ['Control+Tab', 'tab.next'],
  ['Control+Shift+Tab', 'tab.previous'],
  ['Ctrl+Shift+]', 'tab.next'],
  ['Ctrl+Shift+[', 'tab.previous'],
];

/** NOTE: OS の操作（隠す・単語単位の移動）に渡すキー。 */
const BLOCKED = new Set(['Ctrl+H', 'Alt+ArrowLeft', 'Alt+ArrowRight']);

const DISPLAY: Readonly<Record<string, string>> = {
  'Ctrl+H': 'Ctrl+Alt+F',
  'Alt+←': 'Ctrl+[',
  'Alt+→': 'Ctrl+]',
  'Ctrl+Tab': 'Control+Tab',
  'Ctrl+Shift+Tab': 'Control+Shift+Tab',
};

const MODIFIERS: readonly (readonly [name: string, glyph: string])[] = [
  ['Control', '⌃'],
  ['Alt', '⌥'],
  ['Shift', '⇧'],
  ['Ctrl', '⌘'],
];

/** NOTE: `Option` を押すと `event.key` が合成文字（`ƒ` など）になるため、物理キーで判定する。 */
const CODE_KEYS: Readonly<Record<string, string>> = {
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  Backquote: '`',
  Semicolon: ';',
  Quote: "'",
};

function keyOf(event: KeyboardEvent): string {
  if (event.altKey) {
    const letter = /^(?:Key|Digit)(\w)$/.exec(event.code)?.[1];
    const key = letter ?? CODE_KEYS[event.code];
    if (key !== undefined) return canonicalKey(key);
  }
  if (event.key === '{') return '[';
  if (event.key === '}') return ']';
  return canonicalKey(event.key);
}

/** OS に渡すキーでは空文字を返す。 */
export function combo(event: KeyboardEvent): string {
  const key = keyOf(event);
  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Control');
  if (event.metaKey) parts.push('Ctrl');
  if (event.shiftKey && key !== '=') parts.push('Shift');
  if (event.altKey) parts.push('Alt');
  parts.push(key);
  const result = parts.join('+');
  return BLOCKED.has(result) ? '' : result;
}

export function split(shortcut: string): string[] {
  const parts = (DISPLAY[shortcut] ?? shortcut).split('+');
  const key = parts.pop() ?? '';
  return [...MODIFIERS.filter(([name]) => parts.includes(name)).map(([, glyph]) => glyph), key];
}

const REWRITES: Readonly<Record<'ja' | 'en', Rewrites>> = {
  ja: [
    ['エクスプローラーで表示', 'Finder で表示'],
    ['タスクトレイに格納する', 'Dock に残す'],
    ['タスクトレイで起動する', 'バックグラウンドで起動する'],
    ['タスクトレイで動作し続けます', 'Dock で動作し続けます'],
    ['「Ctrl+←」「Ctrl+→」', '「⌥←」「⌥→」'],
  ],
  en: [
    ['Reveal in File Explorer', 'Reveal in Finder'],
    ['Keep Running in the Tray on Close', 'Keep Running in the Dock on Close'],
    ['Start in the Tray at Login', 'Start in the Background at Login'],
    ['in the system tray', 'in the Dock'],
    ['Ctrl+← and Ctrl+→', 'Option+← and Option+→'],
  ],
};

/** 文言の読み込み（`loadMessages`）の後に呼ぶ。 */
export function install(): void {
  setKeyProfile({ combo, split });
  bindKeys(
    ALIASES.map(([key, id]) => ({
      key,
      run: () => {
        runCommand(id);
      },
    })),
  );
  const rewrite = rewriter(REWRITES[getLocale()]);
  rewrite(t);
  setMessageRewrite(rewrite);
  suppressNativeContextMenu();
}
