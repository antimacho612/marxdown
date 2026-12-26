import { invoke } from '@tauri-apps/api/core';

import type { MarpThemes, Settings, SettingsLoad, UserTheme } from '../bindings';
import type { SettingsPlatform } from '../types';
import { listenHere, subscribe } from './events';

const EVENT_SETTINGS_CHANGED = 'marxdown://settings-changed';
const EVENT_THEMES_CHANGED = 'marxdown://themes-changed';

export const settings: SettingsPlatform = {
  readSettings() {
    return invoke<SettingsLoad>('read_settings');
  },

  writeSettings(patch) {
    return invoke<Settings>('write_settings', { patch });
  },

  openSettingsFile() {
    return invoke<void>('open_settings_file');
  },

  onSettingsChanged(handler) {
    return subscribe(() => listenHere(EVENT_SETTINGS_CHANGED, () => handler()));
  },

  listUserThemes() {
    return invoke<UserTheme[]>('list_user_themes');
  },

  openThemesDir() {
    return invoke<void>('open_themes_dir');
  },

  onUserThemesChanged(handler) {
    return subscribe(() => listenHere(EVENT_THEMES_CHANGED, () => handler()));
  },

  readMarpThemes(paths) {
    return invoke<MarpThemes>('read_marp_themes', { paths });
  },

  setZoom(zoom) {
    return invoke<void>('store_set_zoom', { zoom });
  },

  setPanes(panes) {
    return invoke<void>('store_set_panes', { panes });
  },

  setSplit(split) {
    return invoke<void>('store_set_split', { split });
  },
};
