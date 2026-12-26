import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type EventCallback, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';

import { MARKDOWN_EXTENSIONS } from '@/lib/path';

import type { Settings } from './settings-schema';
import type {
  AppInfo,
  Bootstrap,
  BundledFile,
  DirEntry,
  DirTree,
  DiscardChoice,
  DocumentPayload,
  EntriesMoved,
  EntriesRemoved,
  FileChange,
  FileList,
  InstallRefusal,
  MarpThemes,
  Moved,
  OpenRequest,
  Platform,
  RecentEntry,
  SaveResult,
  SettingsLoad,
  TabArrival,
  TraceMark,
  UpdateInfo,
  UserTheme,
  WriteRequest,
} from './types';

const EVENT_OPEN_REQUEST = 'marxdown://open-request';
const EVENT_FILE_CHANGED = 'marxdown://file-changed';
const EVENT_SETTINGS_CHANGED = 'marxdown://settings-changed';
const EVENT_TRAY_OPEN = 'marxdown://tray-open';
const EVENT_TRAY_RESUME = 'marxdown://tray-resume';
const EVENT_SAVE_AND_QUIT = 'marxdown://save-and-quit';
const EVENT_SAVE_AND_CLOSE = 'marxdown://save-and-close';
const EVENT_THEMES_CHANGED = 'marxdown://themes-changed';
const EVENT_WINDOW_MAXIMIZED = 'marxdown://window-maximized';
const EVENT_MAXIMIZE_HOVER = 'marxdown://maximize-hover';
const EVENT_TAB_ARRIVE = 'marxdown://tab-arrive';
const EVENT_TAB_DRAG_OVER = 'marxdown://tab-drag-over';
const EVENT_UPDATE_AVAILABLE = 'marxdown://update-available';
const EVENT_DIR_CHANGED = 'marxdown://dir-changed';
const EVENT_ENTRIES_MOVED = 'marxdown://entries-moved';
const EVENT_ENTRIES_REMOVED = 'marxdown://entries-removed';

/** NOTE: `listen` は全ウィンドウ宛てのイベントも受け取るため、自分のウィンドウ宛てに限る。 */
function listenHere<T>(event: string, handler: EventCallback<T>): Promise<UnlistenFn> {
  return listen<T>(event, handler, { target: getCurrentWebview().label });
}

/** NOTE: `listen` が解決する前に解除されることがある。 */
function subscribe(start: () => Promise<UnlistenFn>): () => void {
  let dispose: UnlistenFn | null = null;
  let disposed = false;

  void start().then((un) => {
    if (disposed) un();
    else dispose = un;
    return un;
  });

  return () => {
    disposed = true;
    dispose?.();
  };
}

declare global {
  // NOTE: `let` / `const` は `globalThis` のプロパティにならない。
  var __MARXDOWN_BOOTSTRAP__: Bootstrap | undefined;
  var __MARXDOWN_T4__: number | undefined;
}

export const tauriPlatform: Platform = {
  kind: 'tauri',

  getBootstrap() {
    return globalThis.__MARXDOWN_BOOTSTRAP__ ?? null;
  },

  readDocument(path, encoding) {
    return invoke<DocumentPayload>('read_document', { path, encoding });
  },

  writeDocument(req: WriteRequest) {
    return invoke<SaveResult>('write_document', { req });
  },

  async resolveAsset(href, baseDir) {
    return convertFileSrc(await invoke<string>('resolve_asset', { href, baseDir }));
  },

  writeAsset(documentPath, extension, data) {
    // NOTE: `Uint8Array` のままでは IPC で渡せない。
    return invoke<string>('write_asset', { documentPath, extension, data: [...data] });
  },

  async allowImageDir(href, baseDir) {
    return convertFileSrc(await invoke<string>('allow_image_dir', { href, baseDir }));
  },

  listDir(path, root) {
    return invoke<DirEntry[]>('list_dir', { path, root });
  },

  listFiles(root) {
    return invoke<FileList>('list_files', { path: root, extensions: MARKDOWN_EXTENSIONS });
  },

  listTree(path, root) {
    return invoke<DirTree>('list_tree', { path, root });
  },

  watchTree(dirs) {
    return invoke<void>('watch_tree', { dirs });
  },

  onDirChanged(handler) {
    return subscribe(() => listenHere<FileChange>(EVENT_DIR_CHANGED, (event) => handler(event.payload.path)));
  },

  createEntry(parent, name, dir) {
    return invoke<string>('create_entry', { parent, name, dir });
  },

  renameEntry(path, newName) {
    return invoke<Moved>('rename_entry', { path, newName });
  },

  moveEntries(paths, dest) {
    return invoke<Moved[]>('move_entries', { paths, dest });
  },

  copyEntries(paths, dest) {
    return invoke<string[]>('copy_entries', { paths, dest });
  },

  trashEntries(paths) {
    return invoke<string[]>('trash_entries', { paths });
  },

  importDropped(paths, dest) {
    return invoke<string[]>('import_dropped', { paths, dest });
  },

  openDroppedFolder(path) {
    return invoke<string>('open_dropped_folder', { path });
  },

  onEntriesMoved(handler) {
    return subscribe(() => listenHere<EntriesMoved>(EVENT_ENTRIES_MOVED, (event) => handler(event.payload)));
  },

  onEntriesRemoved(handler) {
    return subscribe(() => listenHere<EntriesRemoved>(EVENT_ENTRIES_REMOVED, (event) => handler(event.payload)));
  },

  confirmAction(message, confirm) {
    return invoke<boolean>('confirm_action', { message, confirm });
  },

  setSession(paths, active) {
    return invoke<void>('store_set_session', { paths, active });
  },

  pushRecent(path) {
    return invoke<RecentEntry[]>('store_push_recent', { path });
  },

  removeRecent(path) {
    return invoke<RecentEntry[]>('store_remove_recent', { path });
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

  pickFile() {
    return invoke<string | null>('pick_file');
  },

  pickFolder() {
    return invoke<string | null>('pick_folder');
  },

  pickSavePath(suggested) {
    return invoke<string | null>('pick_save_path', { suggested });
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

  inlineImage(src) {
    const path = decodeURIComponent(new URL(src).pathname.slice(1));
    return invoke<string>('inline_image', { path });
  },

  setDirty(dirty) {
    return invoke<void>('set_dirty', { dirty });
  },

  confirmDiscard() {
    return invoke<DiscardChoice>('confirm_discard');
  },

  readSettings() {
    return invoke<SettingsLoad>('read_settings');
  },

  writeSettings(patch) {
    return invoke<Settings>('write_settings', { patch });
  },

  openSettingsFile() {
    return invoke<void>('open_settings_file');
  },

  listUserThemes() {
    return invoke<UserTheme[]>('list_user_themes');
  },

  openThemesDir() {
    return invoke<void>('open_themes_dir');
  },

  readMarpThemes(paths) {
    return invoke<MarpThemes>('read_marp_themes', { paths });
  },

  onUserThemesChanged(handler) {
    return subscribe(() => listenHere(EVENT_THEMES_CHANGED, () => handler()));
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

  onSettingsChanged(handler) {
    return subscribe(() => listenHere(EVENT_SETTINGS_CHANGED, () => handler()));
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

  minimizeWindow() {
    return invoke<void>('window_minimize');
  },

  toggleMaximizeWindow() {
    return invoke<void>('window_toggle_maximize');
  },

  closeWindow() {
    return invoke<void>('window_close');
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

  quitApp() {
    return invoke<void>('app_quit');
  },

  onTrayOpen(handler) {
    return subscribe(() => listenHere(EVENT_TRAY_OPEN, () => handler()));
  },

  onSaveAndQuit(handler) {
    return subscribe(() => listenHere(EVENT_SAVE_AND_QUIT, () => handler()));
  },

  onSaveAndClose(handler) {
    return subscribe(() => listenHere(EVENT_SAVE_AND_CLOSE, () => handler()));
  },

  onTrayResume(handler) {
    return subscribe(() => listenHere<number>(EVENT_TRAY_RESUME, (event) => handler(event.payload)));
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

  ready() {
    return invoke<void>('ready');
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

  openExternal(url) {
    return invoke<void>('open_external', { url });
  },

  checkUpdate() {
    return invoke<UpdateInfo | null>('check_update');
  },

  appInfo() {
    return invoke<AppInfo>('app_info');
  },

  openBundledFile(file: BundledFile) {
    return invoke<void>('open_bundled_file', { file });
  },

  installUpdate() {
    return invoke<InstallRefusal>('install_update');
  },

  onUpdateAvailable(handler) {
    return subscribe(() => listenHere<UpdateInfo>(EVENT_UPDATE_AVAILABLE, (event) => handler(event.payload)));
  },

  openLocalFile(path) {
    return invoke<void>('open_local_file', { path });
  },

  revealInFileManager(path) {
    return invoke<void>('reveal_in_file_manager', { path });
  },

  onOpenRequest(handler) {
    return subscribe(async () => {
      const unlisten = await listenHere<OpenRequest>(EVENT_OPEN_REQUEST, (event) => handler(event.payload));
      const deferred = await invoke<OpenRequest | null>('take_deferred_opens');
      if (deferred !== null) handler(deferred);
      return unlisten;
    });
  },
};
