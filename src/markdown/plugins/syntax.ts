import type { MarkdownIt } from 'markdown-it';

type Plugin = (md: MarkdownIt) => void;

export const SYNTAX_NAMES = [
  'abbreviations',
  'definitionLists',
  'insertions',
  'marks',
  'multilineTables',
  'subscript',
  'superscript',
] as const;

export type SyntaxName = (typeof SYNTAX_NAMES)[number];

const LOADERS: Record<SyntaxName, () => Promise<{ default: Plugin }>> = {
  abbreviations: () => import('markdown-it-abbr'),
  definitionLists: () => import('markdown-it-deflist'),
  insertions: () => import('markdown-it-ins'),
  marks: () => import('markdown-it-mark'),
  multilineTables: () => import('./multiline-tables'),
  subscript: () => import('markdown-it-sub'),
  superscript: () => import('markdown-it-sup'),
};

const loaded = new Map<SyntaxName, Plugin>();

function isSyntaxName(value: string): value is SyntaxName {
  return (SYNTAX_NAMES as readonly string[]).includes(value);
}

export function isLoaded(name: string): boolean {
  return isSyntaxName(name) && loaded.has(name);
}

export async function loadSyntax(names: readonly string[]): Promise<void> {
  const missing = names.filter((name) => isSyntaxName(name) && !loaded.has(name));
  if (missing.length === 0) return;

  await Promise.all(
    missing.map(async (name) => {
      if (!isSyntaxName(name)) return;
      const module = await LOADERS[name]();
      loaded.set(name, module.default);
    }),
  );
}

export function useSyntax(md: MarkdownIt, names: readonly string[]): void {
  for (const name of names) {
    if (!isSyntaxName(name)) continue;
    const plugin = loaded.get(name);
    if (plugin) md.use(plugin);
  }
}
