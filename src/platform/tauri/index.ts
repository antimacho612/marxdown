import type { Platform } from '../types';
import { explorer } from './explorer';
import { files } from './files';
import { lifecycle } from './lifecycle';
import { settings } from './settings';
import { shell } from './shell';
import { windows } from './windows';

export const tauriPlatform: Platform = {
  kind: 'tauri',
  files,
  explorer,
  windows,
  settings,
  lifecycle,
  shell,
};
