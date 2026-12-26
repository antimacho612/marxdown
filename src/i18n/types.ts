import type { ja } from './ja/core';
import type { jaExplorer } from './ja/explorer';
import type { jaHelp } from './ja/help';
import type { jaMarp } from './ja/marp';
import type { jaSettings } from './ja/settings';
import type { jaUpdate } from './ja/update';

type Widen<T> = T extends string
  ? string
  : T extends (...args: never[]) => unknown
    ? T
    : { readonly [K in keyof T]: Widen<T[K]> };

export type Messages = Widen<typeof ja>;
export type ExplorerMessages = Widen<typeof jaExplorer>;
export type HelpMessages = Widen<typeof jaHelp>;
export type MarpMessages = Widen<typeof jaMarp>;
export type SettingsMessages = Widen<typeof jaSettings>;
export type UpdateMessages = Widen<typeof jaUpdate>;
