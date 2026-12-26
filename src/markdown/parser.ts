/** NOTE: `pipeline` の動的 import は、`main` チャンクの予算を実態に合わせるためである。 */
import {
  DEFAULT_CHUNK_BLOCKS,
  DEFAULT_FIRST_CHUNK_BLOCKS,
  type FrontMatterStyle,
  type MarpThemeSet,
  type ParseResult,
} from './protocol';

export interface ParseOptions {
  firstChunkBlocks?: number;
  chunkBlocks?: number;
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
  let nextId = 1;
  const pipeline = import('./pipeline');
  const textStats = import('./text-stats');

  let loadedSyntax = '';

  return {
    async parse(text, options = {}) {
      const id = nextId++;
      const {
        renderChunks,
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
          id,
          chunks: [],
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
      const result = renderChunks(
        text,
        options.firstChunkBlocks ?? DEFAULT_FIRST_CHUNK_BLOCKS,
        options.chunkBlocks ?? DEFAULT_CHUNK_BLOCKS,
        { breaks: options.breaks ?? false, syntax: names },
      );
      const parseMs = performance.now() - started;
      const style = options.frontMatter ?? 'table';

      return {
        id,
        chunks: result.chunks,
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
