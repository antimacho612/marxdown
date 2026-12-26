import type { EditScope } from './scope';

const EDITOR_SELECTOR = '#mx-editor';

export async function mountEditorLazily(): Promise<void> {
  const host = document.querySelector<HTMLElement>(EDITOR_SELECTOR);
  if (!host) return;
  const { mountEditor, focusEditor } = await import('./lazy/editor');
  mountEditor(host);
  focusEditor();
}

export async function setEditScopeLazily(scope: EditScope): Promise<void> {
  const { setEditScope } = await import('./lazy/editor');
  setEditScope(scope);
}

export async function preloadEditor(): Promise<void> {
  await import('./lazy/editor');
}

export async function gotoLineLazily(): Promise<void> {
  const { gotoLine } = await import('./lazy/editor');
  gotoLine();
}

export async function formatTableLazily(): Promise<void> {
  const { formatTableAtCursor } = await import('./lazy/editor');
  formatTableAtCursor();
}

export async function openEditorSearchLazily(replace: boolean): Promise<void> {
  const { openEditorSearch } = await import('./lazy/editor');
  openEditorSearch(replace);
}

export async function closeEditorSearchLazily(): Promise<void> {
  const { closeEditorSearch } = await import('./lazy/editor');
  closeEditorSearch();
}

export async function setSplitSyncLazily(on: boolean): Promise<void> {
  const { setSplitSync } = await import('./lazy/editor');
  setSplitSync(on);
}
