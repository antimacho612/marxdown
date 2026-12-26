export interface Command {
  run: (target?: string) => void;
  /** アプリ全体で動くキー。先頭を画面に表示する。 */
  keys?: readonly CommandKey[];
  /** エディターの本文にフォーカスがあるときだけ動くキー。 */
  editorKey?: string;
  /** メニューとパレットに出す条件。実行は妨げない。 */
  isListed?: () => boolean;
}

/** 引数を渡すキーは `target` を持つ。 */
export type CommandKey = string | { key: string; target: string };

/** 中身は `app/commands.ts` の表から導く。`features` が `app` に依存しないよう、宣言だけをここに置く。 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface CommandTable {}

export type CommandId = keyof CommandTable;

type Commands = Readonly<Record<string, Command>>;

let commands: Commands = {};
let replacedKeys: Partial<Record<CommandId, readonly string[]>> = {};

/** 返す関数は登録を取り消す。 */
export function registerCommands(next: Commands): () => void {
  commands = next;
  return () => {
    if (commands === next) commands = {};
  };
}

/** OS に合わせて、表のキーの代わりに使うキーを決める。キーを登録する前に呼ぶ。 */
export function replaceCommandKeys(next: typeof replacedKeys): void {
  replacedKeys = next;
}

/** 登録が無ければ何もしない。 */
export function runCommand(id: CommandId, target?: string): void {
  commands[id]?.run(target);
}

export function isCommandListed(id: CommandId): boolean {
  const command = commands[id];
  if (!command) return false;
  return command.isListed?.() ?? true;
}

export function commandKeys(): { id: CommandId; key: string; target?: string }[] {
  return idsOf().flatMap((id) =>
    keysOf(id).map((entry) => (typeof entry === 'string' ? { id, key: entry } : { id, ...entry })),
  );
}

export function editorCommandKeys(): { id: CommandId; key: string }[] {
  return idsOf().flatMap((id) => {
    const key = commands[id]?.editorKey;
    return key === undefined ? [] : [{ id, key }];
  });
}

/** 画面に表示するキー。 */
export function shortcutOf(id: CommandId): string | undefined {
  const first = keysOf(id)[0];
  return (typeof first === 'object' ? first.key : first) ?? commands[id]?.editorKey;
}

function idsOf(): CommandId[] {
  return Object.keys(commands) as CommandId[];
}

function keysOf(id: CommandId): readonly CommandKey[] {
  return replacedKeys[id] ?? commands[id]?.keys ?? [];
}
