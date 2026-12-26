import { enabledSyntax, settingsStore } from '@/features/settings';
import { createParser, type MarkdownParser, type ParseOptions } from '@/markdown/parser';

import { loadMarpThemes } from './marp-themes';

let parser: MarkdownParser | null = null;

/** 初めて呼んだときに、パースに使うチャンクの読み込みが始まる。 */
export function getParser(): MarkdownParser {
  parser ??= createParser();
  return parser;
}

export function getParseOptions({ reloadThemes = false } = {}): ParseOptions {
  const { values } = settingsStore;
  return {
    breaks: values['preview.softBreak'],
    syntax: enabledSyntax(values),
    frontMatter: values['preview.frontMatter'],
    marpThemes: () => loadMarpThemes(settingsStore.values['marp.themes'], reloadThemes),
  };
}
