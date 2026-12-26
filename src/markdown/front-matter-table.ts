import { FAILSAFE_SCHEMA, load } from 'js-yaml';

/** NOTE: 自分自身を参照する YAML（`&a [*a]`）は循環した値になる。 */
const MAX_DEPTH = 8;

class TooDeep extends Error {}

export function frontMatterTableHtml(source: string): string | null {
  let data: unknown;
  try {
    data = load(source, { schema: FAILSAFE_SCHEMA });
  } catch {
    return null;
  }
  if (!isMapping(data) || Object.keys(data).length === 0) return null;

  try {
    return `<div class="mx-front-matter" data-mx-front-matter="table">${mapping(data, 0)}</div>`;
  } catch (e) {
    if (e instanceof TooDeep) return null;
    throw e;
  }
}

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mapping(data: Record<string, unknown>, depth: number): string {
  const entries = Object.entries(data);
  if (entries.length === 0) return '<span class="mx-front-matter-empty">{}</span>';
  const rows = entries.map(
    ([key, value]) => `<tr><th scope="row">${escapeHtml(key)}</th><td>${node(value, depth)}</td></tr>`,
  );
  return `<table><tbody>${rows.join('')}</tbody></table>`;
}

function list(items: unknown[], depth: number): string {
  if (items.length === 0) return '<span class="mx-front-matter-empty">[]</span>';
  if (items.every((item) => typeof item === 'string' && item !== '' && !item.includes('\n'))) {
    return `<ul class="mx-front-matter-tags">${items.map((item) => `<li>${escapeHtml(item as string)}</li>`).join('')}</ul>`;
  }
  return `<ul class="mx-front-matter-list">${items.map((item) => `<li>${node(item, depth)}</li>`).join('')}</ul>`;
}

function node(value: unknown, depth: number): string {
  if (typeof value === 'string') return escapeHtml(value.replace(/\n$/, ''));
  if (value === null || value === undefined) return '';
  if (depth + 1 > MAX_DEPTH) throw new TooDeep();
  if (Array.isArray(value)) return list(value, depth + 1);
  if (isMapping(value)) return mapping(value, depth + 1);
  return escapeHtml(String(value));
}

/** NOTE: `plugins/front-matter.ts` から import すると、共有部分が別のチャンクになり critical path が増える。 */
function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"]/g, (char) => HTML_ESCAPES[char] ?? char);
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
