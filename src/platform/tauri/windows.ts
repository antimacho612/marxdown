import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';

import type { TabArrival } from '../bindings';
import type { WindowsPlatform } from '../types';
import { listenHere, subscribe } from './events';

const EVENT_WINDOW_MAXIMIZED = 'marxdown://window-maximized';
const EVENT_MAXIMIZE_HOVER = 'marxdown://maximize-hover';
const EVENT_TAB_ARRIVE = 'marxdown://tab-arrive';
const EVENT_TAB_DRAG_OVER = 'marxdown://tab-drag-over';

export const windows: WindowsPlatform = {
  minimizeWindow() {
    return invoke<void>('window_minimize');
  },

  toggleMaximizeWindow() {
    return invoke<void>('window_toggle_maximize');
  },

  closeWindow() {
    return invoke<void>('window_close');
  },

  isWindowMaximized() {
    return invoke<boolean>('window_is_maximized');
  },

  onWindowMaximizedChanged(handler) {
    return subscribe(() => listenHere<boolean>(EVENT_WINDOW_MAXIMIZED, (event) => handler(event.payload)));
  },

  setSnapLayoutsTarget(rect) {
    return invoke<void>('set_snap_layouts_target', rect);
  },

  onMaximizeHoverChanged(handler) {
    return subscribe(() => listenHere<boolean>(EVENT_MAXIMIZE_HOVER, (event) => handler(event.payload)));
  },

  openSatellite(options = {}) {
    return invoke<void>('open_satellite', {
      paths: options.paths ?? [],
      mode: options.mode ?? null,
      transfer: options.transfer ?? null,
      position: options.position ?? null,
    });
  },

  stashTransfer(payload) {
    return invoke<number>('stash_transfer', { payload });
  },

  takeTransfer(id) {
    return invoke<string | null>('take_transfer', { id });
  },

  sendTabToWindow(target, handoff) {
    return invoke<void>('move_tab_to_window', {
      target,
      paths: handoff.paths ?? [],
      transfer: handoff.transfer ?? null,
    });
  },

  onTabArrive(handler) {
    return subscribe(async () => {
      const unlisten = await listenHere<TabArrival>(EVENT_TAB_ARRIVE, (event) => handler(event.payload));
      const deferred = await invoke<TabArrival[]>('take_deferred_tabs');
      for (const arrival of deferred) handler(arrival);
      return unlisten;
    });
  },

  beginTabDrag(ghost) {
    return invoke<void>('tab_drag_begin', { label: ghost.label, colors: ghost.colors });
  },

  moveTabDrag() {
    return invoke<void>('tab_drag_move');
  },

  endTabDrag() {
    return invoke<string | null>('tab_drag_end');
  },

  onTabDragOver(handler) {
    return subscribe(() => listenHere<boolean>(EVENT_TAB_DRAG_OVER, (event) => handler(event.payload)));
  },

  onDragDrop(handler) {
    return subscribe(() =>
      getCurrentWebview().onDragDropEvent(({ payload }) => {
        if (payload.type === 'leave') {
          handler({ type: 'leave' });
          return;
        }
        const x = payload.position.x / globalThis.devicePixelRatio;
        const y = payload.position.y / globalThis.devicePixelRatio;
        if (payload.type === 'drop') handler({ type: 'drop', paths: payload.paths, x, y });
        else handler({ type: 'over', x, y });
      }),
    );
  },
};
