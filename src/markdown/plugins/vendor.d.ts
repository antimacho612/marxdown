/** NOTE: `@types/markdown-it-footnote` は `@types/markdown-it` に依存し、`markdown-it` 同梱の型と競合する。 */

declare module 'markdown-it-footnote' {
  import type { MarkdownIt } from 'markdown-it';

  const footnote: (md: MarkdownIt) => void;
  export default footnote;
}

declare module 'markdown-it-abbr' {
  import type { MarkdownIt } from 'markdown-it';

  const abbr: (md: MarkdownIt) => void;
  export default abbr;
}

declare module 'markdown-it-deflist' {
  import type { MarkdownIt } from 'markdown-it';

  const deflist: (md: MarkdownIt) => void;
  export default deflist;
}

declare module 'markdown-it-ins' {
  import type { MarkdownIt } from 'markdown-it';

  const ins: (md: MarkdownIt) => void;
  export default ins;
}

declare module 'markdown-it-mark' {
  import type { MarkdownIt } from 'markdown-it';

  const mark: (md: MarkdownIt) => void;
  export default mark;
}

declare module 'markdown-it-sub' {
  import type { MarkdownIt } from 'markdown-it';

  const sub: (md: MarkdownIt) => void;
  export default sub;
}

declare module 'markdown-it-sup' {
  import type { MarkdownIt } from 'markdown-it';

  const sup: (md: MarkdownIt) => void;
  export default sup;
}
