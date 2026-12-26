import MarkdownIt from 'markdown-it';

import en from '../../../docs/keybindings.en.md?raw';
import ja from '../../../docs/keybindings.md?raw';
import type { Locale } from '../routes';

export interface ShortcutRow {
  keys: string;
  keysText: string;
  action: string;
}

export interface ShortcutSection {
  id: string;
  title: string;
  rows: ShortcutRow[];
  notes: string[];
}

export interface Shortcuts {
  intro: string[];
  sections: ShortcutSection[];
}

const SOURCES: Record<Locale, string> = { ja, en };

const SECTION_IDS: Record<Locale, readonly string[]> = {
  ja: ['file', 'navigation', 'view', 'search', 'format', 'explorer'],
  en: ['file', 'navigation', 'view', 'search', 'format', 'explorer'],
};

const md = new MarkdownIt({ html: true });

function stripTags(html: string): string {
  return html
    .replaceAll(/<[^>]+>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

function isLanguageSwitch(inline: string): boolean {
  return /\]\(keybindings(?:\.en)?\.md\)/.test(inline);
}

export function loadShortcuts(locale: Locale): Shortcuts {
  const tokens = md.parse(SOURCES[locale], {});
  const intro: string[] = [];
  const sections: ShortcutSection[] = [];
  let section: ShortcutSection | undefined;
  let row: string[] | undefined;

  for (const [index, token] of tokens.entries()) {
    const next = tokens[index + 1];
    if (token.type === 'heading_open' && token.tag === 'h2' && next) {
      section = {
        id: SECTION_IDS[locale][sections.length] ?? `section-${sections.length + 1}`,
        title: next.content,
        rows: [],
        notes: [],
      };
      sections.push(section);
    } else if (token.type === 'tr_open') {
      row = [];
    } else if (token.type === 'inline' && row && tokens[index - 1]?.type === 'td_open') {
      row.push(md.renderInline(token.content));
    } else if (token.type === 'tr_close' && row) {
      const [keys, action] = row;
      if (section && keys !== undefined && action !== undefined) {
        section.rows.push({ keys, keysText: stripTags(keys), action: stripTags(action) });
      }
      row = undefined;
    } else if (token.type === 'inline' && tokens[index - 1]?.type === 'paragraph_open') {
      if (isLanguageSwitch(token.content)) continue;
      // 日本語では改行が空白として表示されるため詰める。
      const html = md.renderInline(token.content).replaceAll('\n', locale === 'ja' ? '' : ' ');
      if (section) section.notes.push(html);
      else intro.push(html);
    }
  }

  return { intro, sections };
}
