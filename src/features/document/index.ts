export { closeDocument } from './close';
export { confirmDiscard } from './discard';
export { isTextDirty, markClean, setDirty, type UnsavedState } from './dirty';
export { ENCODINGS, reinterpret } from './encoding';
export { effectiveEol, nextEol, toggleEol } from './eol';
export {
  cancelLiveRender,
  latestOutline,
  liveRenderDebug,
  observeLiveRender,
  refreshOutlineOnOpen,
  renderNow,
  scheduleLiveRender,
  setOutlineOnScreen,
  type LiveRenderTiming,
} from './live';
export { cancelPendingOpen } from './navigation';
export { untitledPayload } from './new';
export {
  describeOpenError,
  externalOpenActions,
  isOpened,
  openDocument,
  openPath,
  reloadCurrent,
  scrollTopOf,
  type OpenOptions,
  type OpenResult,
} from './open';
export { configureOpener, getParseOptions, getParser, type OpenerConfig } from './opener';
export { saveAsSafely, saveCurrent, saveSafely } from './save';
export { DocumentSession, type StoredMeta } from './session.svelte';
export {
  documentStore,
  notifyStatus,
  toMeta,
  type Notice,
  type NoticeAction,
  type StoredPayload,
} from './store.svelte';
export { toggleTaskAtLine } from './task';
export {
  attachEditor,
  disposeDocument,
  getDocumentText,
  relabelDocument,
  resetDocumentText,
  setDocumentText,
} from './text';
export { installFileWatch } from './watch';
