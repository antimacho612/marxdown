import { convertFileSrc, invoke } from '@tauri-apps/api/core';

import type { DocumentPayload, FileChange, RecentEntry, SaveResult, WriteRequest } from '../bindings';
import type { FilesPlatform } from '../types';
import { listenHere, subscribe } from './events';

const EVENT_FILE_CHANGED = 'marxdown://file-changed';

export const files: FilesPlatform = {
  readDocument(path, encoding) {
    return invoke<DocumentPayload>('read_document', { path, encoding });
  },

  writeDocument(req: WriteRequest) {
    return invoke<SaveResult>('write_document', { req });
  },

  async resolveAsset(href, baseDir) {
    return convertFileSrc(await invoke<string>('resolve_asset', { href, baseDir }));
  },

  async allowImageDir(href, baseDir) {
    return convertFileSrc(await invoke<string>('allow_image_dir', { href, baseDir }));
  },

  writeAsset(documentPath, extension, data) {
    // NOTE: `Uint8Array` のままでは IPC で渡せない。
    return invoke<string>('write_asset', { documentPath, extension, data: [...data] });
  },

  inlineImage(src) {
    const path = decodeURIComponent(new URL(src).pathname.slice(1));
    return invoke<string>('inline_image', { path });
  },

  watchPath(path) {
    return invoke<void>('watch_path', { path });
  },

  unwatchPath(path) {
    return invoke<void>('unwatch_path', { path });
  },

  onFileChanged(handler) {
    return subscribe(() => listenHere<FileChange>(EVENT_FILE_CHANGED, (event) => handler(event.payload)));
  },

  pickFile() {
    return invoke<string | null>('pick_file');
  },

  pickSavePath(suggested) {
    return invoke<string | null>('pick_save_path', { suggested });
  },

  pushRecent(path) {
    return invoke<RecentEntry[]>('store_push_recent', { path });
  },

  removeRecent(path) {
    return invoke<RecentEntry[]>('store_remove_recent', { path });
  },

  exportHtml(html, suggested) {
    return invoke<string | null>('export_html', { html, suggested });
  },

  exportPdf(suggested) {
    return invoke<string | null>('export_pdf', { suggested });
  },

  printDialog() {
    return invoke<void>('print_dialog');
  },
};
