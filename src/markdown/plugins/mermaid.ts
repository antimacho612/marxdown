import type { MarkdownIt, Token } from 'markdown-it';

const INFO = 'mermaid';

export function mermaidPlugin(md: MarkdownIt): void {
  md.core.ruler.push('mermaid_block', (state) => {
    for (const token of state.tokens) {
      if (token.type === 'fence' && token.info.trim().toLowerCase() === INFO) {
        token.type = 'mermaid_block';
      }
    }
    return true;
  });

  const escape = md.utils.escapeHtml;

  md.renderer.rules['mermaid_block'] = (tokens: Token[], idx: number): string =>
    `<div class="mx-mermaid">${escape(tokens[idx]?.content ?? '')}</div>\n`;
}
