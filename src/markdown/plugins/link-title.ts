import type { MarkdownIt, StateCore } from 'markdown-it';

export function linkTitlePlugin(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'mx_link_title', (state: StateCore) => {
    for (const token of state.tokens) {
      if (token.type !== 'inline' || !token.children) continue;

      for (const child of token.children) {
        if (child.type !== 'link_open') continue;
        if (child.markup === 'autolink' || child.markup === 'linkify') continue;
        if (child.attrGet('title') !== null) continue;

        const href = child.attrGet('href');
        if (href) child.attrSet('title', href);
      }
    }

    return true;
  });
}
