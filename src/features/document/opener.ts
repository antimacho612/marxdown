import type { MarkdownParser, ParseOptions } from '@/markdown/parser';
import type { FrontMatterStyle } from '@/markdown/protocol';

import { loadMarpThemes } from './marp-themes';
import type { StoredMeta } from './session.svelte';

export interface OpenerConfig {
  parser: MarkdownParser;
  onOpened: (meta: StoredMeta, options: { remember: boolean }) => void;
  onMissing: (path: string) => void;
  /** `document` は `settings` を参照できないため、設定はパースのたびに読む関数で受け取る。 */
  softBreak: () => boolean;
  syntax: () => readonly string[];
  frontMatter?: () => FrontMatterStyle;
  marpThemes?: () => readonly string[];
}

let config: OpenerConfig | null = null;

export function configureOpener(next: OpenerConfig): void {
  config = next;
}

export function getOpener(): OpenerConfig | null {
  return config;
}

export function getParser(): MarkdownParser | null {
  return config?.parser ?? null;
}

export function getParseOptions({ reloadThemes = false } = {}): ParseOptions {
  return {
    breaks: config?.softBreak() ?? false,
    syntax: config?.syntax() ?? [],
    frontMatter: config?.frontMatter?.() ?? 'table',
    marpThemes: () => loadMarpThemes(config?.marpThemes?.() ?? [], reloadThemes),
  };
}
