import type { MarpThemes, Settings } from '../bindings';
import { DEFAULT_SETTINGS } from '../settings-schema';
import type { SettingsPlatform } from '../types';
import { brokenSettings, SAMPLE_USER_THEME, userThemesNow } from './seeds';
import { loadFs, loadState, saveState } from './store';

export const settings: SettingsPlatform = {
  async readSettings() {
    return { values: loadState().settings, broken: brokenSettings() };
  },

  async writeSettings(patch) {
    const broken = brokenSettings();
    if (broken) throw { kind: 'settings-broken', message: broken.message };

    const state = loadState();
    const merged: Settings = { ...state.settings };
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) Object.assign(merged, { [key]: DEFAULT_SETTINGS[key as keyof Settings] });
      else Object.assign(merged, { [key]: value });
    }
    state.settings = merged;
    saveState(state);
    return merged;
  },

  async openSettingsFile() {
    console.info('[marxdown] openSettingsFile');
  },

  onSettingsChanged() {
    return () => {};
  },

  async listUserThemes() {
    return userThemesNow();
  },

  async openThemesDir() {
    const state = loadState();
    if (state.userThemes.length === 0) {
      state.userThemes = [SAMPLE_USER_THEME];
      saveState(state);
    }
    console.info('[marxdown] openThemesDir');
  },

  onUserThemesChanged() {
    return () => {};
  },

  async readMarpThemes(paths): Promise<MarpThemes> {
    const fs = loadFs();
    return {
      themes: paths.flatMap((path) => (fs[path] ? [{ path, css: fs[path].content }] : [])),
      problems: paths.flatMap((path) => (fs[path] ? [] : [{ path, kind: 'missing' as const }])),
    };
  },

  async setZoom(zoom) {
    const state = loadState();
    state.zoom = zoom;
    saveState(state);
  },

  async setPanes(panes) {
    const state = loadState();
    state.panes = panes;
    saveState(state);
  },

  async setSplit(split) {
    const state = loadState();
    state.split = split;
    saveState(state);
  },
};
