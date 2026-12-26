/** Shiki は文法だけでバンドルの予算を超えるため使わない（OQ-07）。 */
import hljs from 'highlight.js/lib/core';

import { sanitize } from '@/markdown/sanitize';

const LANGUAGES = {
  bash: () => import('highlight.js/lib/languages/bash'),
  c: () => import('highlight.js/lib/languages/c'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  css: () => import('highlight.js/lib/languages/css'),
  diff: () => import('highlight.js/lib/languages/diff'),
  go: () => import('highlight.js/lib/languages/go'),
  ini: () => import('highlight.js/lib/languages/ini'),
  java: () => import('highlight.js/lib/languages/java'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  json: () => import('highlight.js/lib/languages/json'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  python: () => import('highlight.js/lib/languages/python'),
  rust: () => import('highlight.js/lib/languages/rust'),
  sql: () => import('highlight.js/lib/languages/sql'),
  typescript: () => import('highlight.js/lib/languages/typescript'),
  xml: () => import('highlight.js/lib/languages/xml'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
} as const;

type LanguageName = keyof typeof LANGUAGES;

const LANGUAGE_CLASS = /(?:^|\s)language-([\w+#-]+)/;

/** 言語を登録する前に別名を解決する必要があるため、`registerAliases` を使わない。 */
const ALIASES: Record<string, LanguageName> = {
  bash: 'bash',
  c: 'c',
  'c++': 'cpp',
  cc: 'cpp',
  cpp: 'cpp',
  cs: 'csharp',
  csharp: 'csharp',
  css: 'css',
  diff: 'diff',
  go: 'go',
  golang: 'go',
  html: 'xml',
  ini: 'ini',
  java: 'java',
  javascript: 'javascript',
  js: 'javascript',
  json: 'json',
  jsonc: 'json',
  jsx: 'javascript',
  markdown: 'markdown',
  md: 'markdown',
  mjs: 'javascript',
  patch: 'diff',
  py: 'python',
  python: 'python',
  rs: 'rust',
  rust: 'rust',
  sh: 'bash',
  shell: 'bash',
  sql: 'sql',
  toml: 'ini',
  ts: 'typescript',
  tsx: 'typescript',
  typescript: 'typescript',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  zsh: 'bash',
};

const registered = new Set<LanguageName>();

export function resolveLanguage(raw: string): LanguageName | null {
  return ALIASES[raw.toLowerCase()] ?? null;
}

export function languageOf(code: Element): LanguageName | null {
  const matched = LANGUAGE_CLASS.exec(code.className);
  const raw = matched?.[1];
  return raw === undefined ? null : resolveLanguage(raw);
}

export async function highlightElement(code: HTMLElement): Promise<void> {
  const language = languageOf(code);
  if (language === null) return;

  await ensureRegistered(language);

  const source = code.textContent ?? '';
  if (source === '') return;

  const { value } = hljs.highlight(source, { language, ignoreIllegals: true });

  // DOM に入れる HTML は必ずサニタイズする（ADR-0006）。
  code.innerHTML = sanitize(value);
}

async function ensureRegistered(language: LanguageName): Promise<void> {
  if (registered.has(language)) return;
  const module = await LANGUAGES[language]();
  hljs.registerLanguage(language, module.default);
  registered.add(language);
}
