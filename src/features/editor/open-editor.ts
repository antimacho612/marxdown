const EDITOR_SELECTOR = '#mx-editor';

export async function mountEditorLazily(): Promise<void> {
  const host = document.querySelector<HTMLElement>(EDITOR_SELECTOR);
  if (!host) return;
  const { mountEditor, focusEditor } = await import('./lazy/editor');
  mountEditor(host);
  focusEditor();
}

/** NOTE: `display: none` の間、Monaco は寸法を保持しない（ADR-0009）。 */
export async function relayoutEditorLazily(): Promise<void> {
  const { relayoutEditor } = await import('./lazy/editor');
  relayoutEditor();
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
