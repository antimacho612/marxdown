export { closeDocument } from './close';
export { DocumentSession, emptySession, type StoredMeta, type UnsavedState } from './document-session.svelte';
export { ENCODINGS, reinterpret } from './encoding';
export { moveCurrentTabToMainLazily, receiveTabLazily } from './join-window';
export { liveRender, type LiveRenderTiming } from './live';
export { externalOpenActions, isOpened, openDocument, scrollTopOf, type OpenResult } from './load';
export { cancelPendingOpen } from './navigation';
export { untitledPayload } from './new';
export {
  moveCurrentTabToSatellite,
  moveTabToSatellite,
  openPathInSatellite,
  takeTabTransfer,
  type TabTransfer,
} from './new-window';
export { openPath, reloadCurrent, type OpenOptions } from './open';
export { getParseOptions, getParser } from './parser';
export { restoreSession, watchSession } from './previous-tabs.svelte';
export { recentStore } from './recent.svelte';
export { confirmDiscard, saveAsSafely, saveCurrent, saveSafely } from './save';
export { shown, toMeta, type StoredPayload } from './shown.svelte';
export { default as TabStrip } from './TabStrip.svelte';
export { toggleTaskAtLine } from './task';
export {
  attachEditor,
  detachEditor,
  disposeDocument,
  getDocumentText,
  relabelDocument,
  restoreUnsaved,
  setDocumentText,
} from './text';
export { saveThenCloseWindow, saveThenQuit, watchUnsaved } from './unsaved.svelte';
export { installFileWatch } from './watch';
export { workspace, type Tab } from './workspace.svelte';
