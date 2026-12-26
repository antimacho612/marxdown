/** NOTE: 閉じたディレクトリの中身は開くまで分からないため、絞り込みの対象にしない。 */
import { MARKDOWN_EXTENSIONS } from '@/lib/path';
import type { DirEntry, TreeNode } from '@/platform';

export function parseExtensions(input: string): string[] {
  const parts = input
    .split(/[\s,、]+/)
    .map((part) => part.replace(/^[*.]+/, '').toLowerCase())
    .filter((part) => part !== '');
  return parts.filter((part, index) => parts.indexOf(part) === index);
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  return index <= 0 ? '' : name.slice(index + 1).toLowerCase();
}

class FilterStore {
  markdownOnly = $state(false);

  extensionsInput = $state('');

  extensionsOpen = $state(false);

  extensions = $derived(parseExtensions(this.extensionsInput));

  allowed = $derived<readonly string[] | null>(
    this.extensions.length > 0 ? this.extensions : this.markdownOnly ? MARKDOWN_EXTENSIONS : null,
  );
}

export const filterStore = new FilterStore();

export function visibleEntries<T extends Pick<DirEntry, 'name' | 'dir'>>(entries: readonly T[]): readonly T[] {
  const allowed = filterStore.allowed;
  if (allowed === null) return entries;
  return entries.filter((entry) => entry.dir || allowed.includes(extensionOf(entry.name)));
}

export function visibleTree(nodes: readonly TreeNode[]): TreeNode[] {
  return visibleEntries(nodes).map((node) =>
    node.children.length === 0 ? node : { ...node, children: visibleTree(node.children) },
  );
}

export function resetFilter(): void {
  filterStore.markdownOnly = false;
  filterStore.extensionsInput = '';
  filterStore.extensionsOpen = false;
}
