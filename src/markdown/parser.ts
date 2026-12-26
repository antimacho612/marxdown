/** NOTE: `pipeline` の動的 import は、`main` チャンクの予算を実態に合わせるためである。 */
import { type FrontMatterStyle, type MarpThemeSet, type ParseResult } from './protocol';

export interface ParseOptions {
  breaks?: boolean;
  syntax?: readonly string[];
  frontMatter?: FrontMatterStyle;
  marpThemes?: () => Promise<MarpThemeSet>;
}

const NO_THEMES: MarpThemeSet = { themes: [], problems: [] };

export interface MarkdownParser {
  parse(text: string, options?: ParseOptions): Promise<ParseResult>;
  dispose(): void;
}

export function createParser(): MarkdownParser {
  const pipeline = import('./pipeline');
  const textStats = import('./text-stats');

  let loadedSyntax = '';

  return {
    async parse(text, options = {}) {
      const {
        renderBlocks,
        resetMarkdownIt,
        loadSyntax,
        marpFrontMatter,
        frontMatterCodeHtml,
        mathPlugin,
        extractOutline,
      } = await pipeline;
      const { measure } = await textStats;

      const frontMatter = marpFrontMatter(text);
      if (frontMatter !== null) {
        const { renderMarp } = await import('./marp');
        const started = performance.now();
        const rendered = renderMarp(text, { mathPlugin, extractOutline }, (await options.marpThemes?.()) ?? NO_THEMES);
        return {
          blocks: [],
          outline: rendered.outline,
          frontMatter,
          frontMatterHtml: null,
          parseMs: performance.now() - started,
          textStats: measure(text),
          marp: rendered,
        };
      }

      const names = options.syntax ?? [];
      const key = names.toSorted().join(',');
      if (key !== loadedSyntax) {
        await loadSyntax(names);
        resetMarkdownIt();
        loadedSyntax = key;
      }

      const started = performance.now();
      const result = renderBlocks(text, { breaks: options.breaks ?? false, syntax: names });
      const parseMs = performance.now() - started;
      const style = options.frontMatter ?? 'table';

      return {
        blocks: result.blocks,
        outline: result.outline,
        frontMatter: result.frontMatter,
        frontMatterHtml: await frontMatterHtml(result.frontMatter, style, frontMatterCodeHtml),
        parseMs,
        textStats: measure(text),
      };
    },
    dispose() {},
  };
}

async function frontMatterHtml(
  source: string | null,
  style: FrontMatterStyle,
  codeHtml: (source: string) => string,
): Promise<string | null> {
  if (source === null || style === 'hidden') return null;
  if (style === 'table') {
    const { frontMatterTableHtml } = await import('./front-matter-table');
    const table = frontMatterTableHtml(source);
    if (table !== null) return table;
  }
  return codeHtml(source);
}
