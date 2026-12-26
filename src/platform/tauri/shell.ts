import { invoke } from '@tauri-apps/api/core';

import type { AppInfo, BundledFile, InstallRefusal, UpdateInfo } from '../bindings';
import type { ShellPlatform } from '../types';
import { listenHere, subscribe } from './events';

const EVENT_UPDATE_AVAILABLE = 'marxdown://update-available';

export const shell: ShellPlatform = {
  openExternal(url) {
    return invoke<void>('open_external', { url });
  },

  openLocalFile(path) {
    return invoke<void>('open_local_file', { path });
  },

  revealInFileManager(path) {
    return invoke<void>('reveal_in_file_manager', { path });
  },

  openBundledFile(file: BundledFile) {
    return invoke<void>('open_bundled_file', { file });
  },

  appInfo() {
    return invoke<AppInfo>('app_info');
  },

  confirmAction(message, confirm) {
    return invoke<boolean>('confirm_action', { message, confirm });
  },

  checkUpdate() {
    return invoke<UpdateInfo | null>('check_update');
  },

  installUpdate() {
    return invoke<InstallRefusal>('install_update');
  },

  onUpdateAvailable(handler) {
    return subscribe(() => listenHere<UpdateInfo>(EVENT_UPDATE_AVAILABLE, (event) => handler(event.payload)));
  },
};
