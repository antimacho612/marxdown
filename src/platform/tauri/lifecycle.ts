import { invoke } from '@tauri-apps/api/core';

import type { DiscardChoice, OpenRequest, TraceMark } from '../bindings';
import type { LifecyclePlatform } from '../types';
import { listenHere, subscribe } from './events';

const EVENT_OPEN_REQUEST = 'marxdown://open-request';
const EVENT_TRAY_OPEN = 'marxdown://tray-open';
const EVENT_TRAY_RESUME = 'marxdown://tray-resume';
const EVENT_SAVE_AND_QUIT = 'marxdown://save-and-quit';
const EVENT_SAVE_AND_CLOSE = 'marxdown://save-and-close';

export const lifecycle: LifecyclePlatform = {
  getBootstrap() {
    return globalThis.__MARXDOWN_BOOTSTRAP__ ?? null;
  },

  ready() {
    return invoke<void>('ready');
  },

  setSession(paths, active) {
    return invoke<void>('store_set_session', { paths, active });
  },

  setDirty(dirty) {
    return invoke<void>('set_dirty', { dirty });
  },

  confirmDiscard() {
    return invoke<DiscardChoice>('confirm_discard');
  },

  quitApp() {
    return invoke<void>('app_quit');
  },

  onSaveAndQuit(handler) {
    return subscribe(() => listenHere(EVENT_SAVE_AND_QUIT, () => handler()));
  },

  onSaveAndClose(handler) {
    return subscribe(() => listenHere(EVENT_SAVE_AND_CLOSE, () => handler()));
  },

  onOpenRequest(handler) {
    return subscribe(async () => {
      const unlisten = await listenHere<OpenRequest>(EVENT_OPEN_REQUEST, (event) => handler(event.payload));
      const deferred = await invoke<OpenRequest | null>('take_deferred_opens');
      if (deferred !== null) handler(deferred);
      return unlisten;
    });
  },

  onTrayOpen(handler) {
    return subscribe(() => listenHere(EVENT_TRAY_OPEN, () => handler()));
  },

  onTrayResume(handler) {
    return subscribe(() => listenHere<number>(EVENT_TRAY_RESUME, (event) => handler(event.payload)));
  },

  reportTrace(marks: TraceMark[]) {
    return invoke<void>('report_trace', { marks });
  },

  warmDone(requestId, path, detail, kind) {
    return invoke<number | null>('warm_done', { requestId, path, detail, kind });
  },

  benchInputDone(json) {
    return invoke<void>('bench_input_done', { json });
  },
};
