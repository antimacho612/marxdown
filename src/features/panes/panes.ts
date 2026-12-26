import { viewStore } from '@/features/view';
import { getPlatform, type Bootstrap, type Panes } from '@/platform';

export const PANE_WIDTH_DEFAULT = 240;
export const PANE_WIDTH_MIN = 180;
export const PANE_WIDTH_MAX = 640;

const PERSIST_DEBOUNCE_MS = 400;

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function initPanes(bootstrap: Bootstrap | null): void {
  const panes = bootstrap?.panes;
  if (!panes) return;

  viewStore.panes = {
    left: { open: panes.left.open, width: clampPaneWidth(panes.left.width) },
    right: { open: panes.right.open, width: clampPaneWidth(panes.right.width) },
  };
}

export function toggleLeftPane(): void {
  setLeftPaneOpen(!viewStore.panes.left.open);
}

export function openLeftPane(): void {
  setLeftPaneOpen(true);
}

export function setLeftPaneOpen(open: boolean): void {
  if (viewStore.panes.left.open === open) return;
  viewStore.panes.left.open = open;
  schedulePersist();
}

export function setLeftPaneWidth(width: number, persist = true): number {
  const next = clampPaneWidth(width);
  viewStore.panes.left.width = next;
  if (persist) schedulePersist();
  return next;
}

export function toggleRightPane(): void {
  setRightPaneOpen(!viewStore.panes.right.open);
}

export function openRightPane(): void {
  setRightPaneOpen(true);
}

export function setRightPaneOpen(open: boolean): void {
  if (viewStore.panes.right.open === open) return;
  viewStore.panes.right.open = open;
  schedulePersist();
}

export function setRightPaneWidth(width: number, persist = true): number {
  const next = clampPaneWidth(width);
  viewStore.panes.right.width = next;
  if (persist) schedulePersist();
  return next;
}

export function clampPaneWidth(width: number): number {
  if (!Number.isFinite(width)) return PANE_WIDTH_DEFAULT;
  return Math.min(PANE_WIDTH_MAX, Math.max(PANE_WIDTH_MIN, Math.round(width)));
}

function schedulePersist(): void {
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void getPlatform().settings.setPanes(snapshot());
  }, PERSIST_DEBOUNCE_MS);
}

function snapshot(): Panes {
  const panes = viewStore.panes;
  return { left: { ...panes.left }, right: { ...panes.right } };
}
