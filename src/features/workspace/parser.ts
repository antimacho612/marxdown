import { enabledSyntax, settingsStore } from '@/features/settings';
import { once } from '@/lib/once';
import { createParser, type ParseOptions } from '@/markdown/parser';

import { loadMarpThemes } from './marp-themes';

/** 初めて呼んだときに、パースに使うチャンクの読み込みが始まる。 */
export const getParser = once(createParser);

export function getParseOptions({ reloadThemes = false } = {}): ParseOptions {
  const { values } = settingsStore;
  return {
    breaks: values['preview.softBreak'],
    syntax: enabledSyntax(values),
    frontMatter: values['preview.frontMatter'],
    marpThemes: () => loadMarpThemes(settingsStore.values['marp.themes'], reloadThemes),
  };
}
