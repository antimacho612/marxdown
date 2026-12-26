import { openPathInSatellite, shown, workspace } from '@/features/workspace';
import { t } from '@/i18n';
import { describeOpenError } from '@/i18n/describe-error';
import { loadExplorerMessages, tExplorer } from '@/i18n/explorer';
import { noticeStore } from '@/lib/notices.svelte';
import { dirOf, relocatePath, splitPath } from '@/lib/path';
import { statusMessage } from '@/lib/status-message.svelte';
import { getPlatform, type DirEntry } from '@/platform';

import { expandDir, refreshDirs, treeStore } from '../tree.svelte';
import { toAsciiTree } from './ascii-tree';
import { visibleTree } from './filter.svelte';
import { markdownLink, relativeToRoot } from './link';
import { withDefaultExtension } from './name';
import { forgetPaths, selection, selectOnly } from './selection.svelte';

function fail(e: unknown, subject: string): void {
  noticeStore.current = { level: 'error', message: tExplorer.operationFailed(describeOpenError(e, subject)) };
}

export function findEntry(path: string): DirEntry | null {
  for (const list of Object.values(treeStore.entries)) {
    const found = list.find((entry) => entry.path === path);
    if (found) return found;
  }
  return null;
}

export function siblingNames(parent: string): string[] {
  return (treeStore.entries[parent] ?? []).map((entry) => entry.name);
}

export function destinationOf(path: string | null): string | null {
  const root = treeStore.root;
  if (path === null || root === null || path === root) return root;
  const entry = findEntry(path);
  if (entry === null) return root;
  return entry.dir ? entry.path : dirOf(entry.path);
}

function focusLater(path: string): void {
  selectOnly(path);
  treeStore.focusPath = path;
  selection.refocus = path;
}

function parentsOf(paths: readonly string[]): string[] {
  return [...new Set(paths.map((path) => dirOf(path)))];
}

export async function startCreate(dir: boolean, base: string | null = null): Promise<void> {
  const parent = destinationOf(base ?? treeStore.focusPath);
  if (parent === null) return;
  if (parent !== treeStore.root) await expandDir(parent);
  selection.editing = { kind: 'create', parent, dir };
}

export async function commitCreate(parent: string, dir: boolean, typed: string): Promise<void> {
  selection.editing = null;
  const name = dir ? typed : withDefaultExtension(typed);
  try {
    const created = await getPlatform().explorer.createEntry(parent, name, dir);
    await refreshDirs([parent]);
    if (name.startsWith('.')) {
      statusMessage.show(tExplorer.hiddenCreated(name));
      return;
    }
    focusLater(created);
    if (!dir) await workspace.openPath(created);
  } catch (e) {
    fail(e, name);
  }
}

export function startRename(path: string): void {
  if (path === treeStore.root) return;
  selection.editing = { kind: 'rename', path };
}

export async function commitRename(path: string, name: string): Promise<void> {
  selection.editing = null;
  if (name === splitPath(path).name) return;
  try {
    const moved = await getPlatform().explorer.renameEntry(path, name);
    await refreshDirs([dirOf(path)]);
    focusLater(moved.to);
  } catch (e) {
    fail(e, name);
  }
}

function hasDirtyTab(paths: readonly string[]): boolean {
  return workspace.tabs.some((tab) => {
    const path = tab.meta.path;
    return path !== null && tab.isDirty && paths.some((target) => relocatePath(path, target, target) !== null);
  });
}

export function visibleOrder(): string[] {
  return [...document.querySelectorAll<HTMLElement>('.mx-tree__item[data-mx-path]')].map(
    (item) => item.dataset['mxPath'] ?? '',
  );
}

export async function trashTargets(paths: readonly string[]): Promise<void> {
  const root = treeStore.root;
  const targets = paths.filter((path) => path !== root);
  if (targets.length === 0) return;

  const platform = getPlatform();
  const names = targets.map((path) => splitPath(path).name);
  if (
    !(await platform.shell.confirmAction(
      tExplorer.confirmTrash(names, hasDirtyTab(targets)),
      tExplorer.confirmTrashButton,
    ))
  ) {
    return;
  }

  const order = visibleOrder();
  const last = Math.max(...targets.map((path) => order.indexOf(path)));
  const next = order
    .slice(last + 1)
    .find((path) => targets.every((target) => relocatePath(path, target, target) === null));

  try {
    const removed = await platform.explorer.trashEntries([...targets]);
    forgetPaths(removed);
    if (removed.length > 0) statusMessage.show(tExplorer.trashed(removed.length));
    if (next !== undefined) focusLater(next);
  } catch (e) {
    fail(e, names.join(', '));
  } finally {
    await refreshDirs(parentsOf(targets));
  }
}

export function setClipboard(paths: readonly string[], mode: 'copy' | 'cut'): void {
  if (paths.length === 0) return;
  selection.clipboard = { paths: [...paths], mode };
}

/** 切り取りと貼り付けの 2 手が意図の確認になるため、確認しない。 */
export async function paste(base: string | null): Promise<void> {
  const clipboard = selection.clipboard;
  const dest = destinationOf(base);
  if (clipboard === null || dest === null) return;

  if (clipboard.mode === 'cut') {
    selection.clipboard = null;
    await moveTo(clipboard.paths, dest);
    return;
  }
  await copyTo(clipboard.paths, dest);
}

export async function copyTo(paths: readonly string[], dest: string): Promise<void> {
  try {
    const created = await getPlatform().explorer.copyEntries([...paths], dest);
    await refreshDirs([dest]);
    statusMessage.show(tExplorer.copied(created.length));
    const first = created[0];
    if (first !== undefined) focusLater(first);
  } catch (e) {
    fail(e, splitPath(dest).name);
    await refreshDirs([dest]);
  }
}

export async function moveTo(paths: readonly string[], dest: string): Promise<void> {
  try {
    const moved = await getPlatform().explorer.moveEntries([...paths], dest);
    if (moved.length > 0) statusMessage.show(tExplorer.moved(moved.length));
    const first = moved[0];
    if (first !== undefined) focusLater(first.to);
  } catch (e) {
    fail(e, splitPath(dest).name);
  } finally {
    await refreshDirs([dest, ...parentsOf(paths)]);
  }
}

/** 1 手で起きる操作のため、移動の前に確認する（ADR-0020 §3.1）。 */
export async function dropEntries(paths: readonly string[], dest: string, copy: boolean): Promise<void> {
  if (copy) {
    await copyTo(paths, dest);
    return;
  }
  const names = paths.map((path) => splitPath(path).name);
  const destName = splitPath(dest).name || dest;
  if (!(await getPlatform().shell.confirmAction(tExplorer.confirmMove(names, destName), tExplorer.confirmMoveButton)))
    return;
  await moveTo(paths, dest);
}

export async function importDropped(paths: readonly string[], dest: string): Promise<void> {
  try {
    const created = await getPlatform().explorer.importDropped([...paths], dest);
    if (dest !== treeStore.root) await expandDir(dest);
    await refreshDirs([dest]);
    statusMessage.show(tExplorer.copied(created.length));
    const first = created[0];
    if (first !== undefined) focusLater(first);
  } catch (e) {
    fail(e, splitPath(dest).name);
  }
}

async function writeClipboard(text: string, done: string, failed: string = t.status.pathCopyFailed): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    statusMessage.show(done);
  } catch {
    // 権限が無い場合やセキュアコンテキストでない場合に失敗する。
    statusMessage.show(failed);
  }
}

export async function copyPaths(paths: readonly string[], relative: boolean): Promise<void> {
  const root = treeStore.root;
  const lines = paths.map((path) => (relative && root !== null ? relativeToRoot(path, root) : path));
  await writeClipboard(lines.join('\n'), t.status.pathCopied);
}

export async function copyMarkdownLink(path: string): Promise<void> {
  const current = shown.session.meta?.path ?? null;
  const from = current === null ? treeStore.root : dirOf(current);
  if (from === null) return;
  await writeClipboard(markdownLink(path, from), tExplorer.linkCopied);
}

export async function copyTree(path: string): Promise<void> {
  // NOTE: コマンドパレットからは、`tExplorer` を読み込む前に呼ばれることがある。
  await loadExplorerMessages();
  const root = treeStore.root ?? path;
  let text: string;
  let truncated: boolean;
  try {
    const tree = await getPlatform().explorer.listTree(path, root);
    text = toAsciiTree({ ...tree, nodes: visibleTree(tree.nodes) });
    truncated = tree.truncated;
  } catch (e) {
    fail(e, splitPath(path).name || path);
    return;
  }
  await writeClipboard(text, truncated ? tExplorer.treeCopiedPartial : tExplorer.treeCopied, tExplorer.treeCopyFailed);
}

export async function revealEntry(path: string): Promise<void> {
  try {
    await getPlatform().shell.revealInFileManager(path);
  } catch (e) {
    fail(e, path);
  }
}

export function openEntry(path: string, satellite = false): void {
  void (satellite ? openPathInSatellite(path) : workspace.openPath(path));
}
