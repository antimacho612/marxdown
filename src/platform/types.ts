/** `src-tauri` と受け渡す型は `bindings.ts` に生成され、ここにはフロントだけが使う型を置く。 */
import type {
  AppInfo,
  Bootstrap,
  BundledFile,
  DirEntry,
  DirTree,
  DiscardChoice,
  DocumentPayload,
  Encoding,
  EntriesMoved,
  EntriesRemoved,
  FileChange,
  FileList,
  GhostColors,
  InstallRefusal,
  MarpThemes,
  Moved,
  OpenRequest,
  Panes,
  Position,
  RecentEntry,
  SaveResult,
  Settings,
  SettingsLoad,
  TabArrival,
  TraceMark,
  UpdateInfo,
  UserTheme,
  ViewMode,
  WriteRequest,
} from './bindings';
import type { SettingsPatch } from './settings-schema';

export const DEFAULT_PANES: Panes = {
  left: { open: false, width: 240 },
  right: { open: false, width: 240 },
};

export const SPLIT_DEFAULT = 0.5;
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;

export const MAIN_WINDOW = 'main';

export interface TabDragGhost {
  label: string;
  colors: GhostColors;
}

/** NOTE: WebView の `DataTransfer` からはファイルの絶対パスを取得できない。 */
export type DragDropEvent =
  { type: 'over'; x: number; y: number } | { type: 'drop'; paths: string[]; x: number; y: number } | { type: 'leave' };

export type WarmKind = 'warm' | 'tray-resume';

export interface FilesPlatform {
  readDocument(path: string, encoding?: Encoding): Promise<DocumentPayload>;
  writeDocument(req: WriteRequest): Promise<SaveResult>;
  resolveAsset(href: string, baseDir: string): Promise<string>;
  allowImageDir(href: string, baseDir: string): Promise<string>;
  writeAsset(documentPath: string, extension: string, data: Uint8Array): Promise<string>;
  inlineImage(src: string): Promise<string>;
  watchPath(path: string): Promise<void>;
  unwatchPath(path: string): Promise<void>;
  onFileChanged(handler: (change: FileChange) => void): () => void;
  pickFile(): Promise<string | null>;
  pickSavePath(suggested: string | null): Promise<string | null>;
  pushRecent(path: string): Promise<RecentEntry[]>;
  removeRecent(path: string): Promise<RecentEntry[]>;
  exportHtml(html: string, suggested: string | null): Promise<string | null>;
  /** macOS では `invalid-argument` で失敗する。 */
  exportPdf(suggested: string | null): Promise<string | null>;
  printDialog(): Promise<void>;
}

export interface ExplorerPlatform {
  pickFolder(): Promise<string | null>;
  openDroppedFolder(path: string): Promise<string>;
  listDir(path: string, root: string): Promise<DirEntry[]>;
  listFiles(root: string): Promise<FileList>;
  listTree(path: string, root: string): Promise<DirTree>;
  watchTree(dirs: string[]): Promise<void>;
  onDirChanged(handler: (dir: string) => void): () => void;
  createEntry(parent: string, name: string, dir: boolean): Promise<string>;
  renameEntry(path: string, newName: string): Promise<Moved>;
  moveEntries(paths: string[], dest: string): Promise<Moved[]>;
  copyEntries(paths: string[], dest: string): Promise<string[]>;
  trashEntries(paths: string[]): Promise<string[]>;
  importDropped(paths: string[], dest: string): Promise<string[]>;
  onEntriesMoved(handler: (event: EntriesMoved) => void): () => void;
  onEntriesRemoved(handler: (event: EntriesRemoved) => void): () => void;
}

export interface WindowsPlatform {
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<boolean>;
  onWindowMaximizedChanged(handler: (maximized: boolean) => void): () => void;
  setSnapLayoutsTarget(rect: { x: number; y: number; width: number; height: number }): Promise<void>;
  onMaximizeHoverChanged(handler: (hovered: boolean) => void): () => void;
  openSatellite(options?: { paths?: string[]; mode?: ViewMode; transfer?: number; position?: Position }): Promise<void>;
  /** 預けられるのは 1 件だけである。 */
  stashTransfer(payload: string): Promise<number>;
  takeTransfer(id: number): Promise<string | null>;
  sendTabToWindow(target: string, handoff: { paths?: string[]; transfer?: number }): Promise<void>;
  /** 主ウィンドウでは、購読より前に届いていた標準入力も `handler` へ渡す。 */
  onTabArrive(handler: (arrival: TabArrival) => void): () => void;
  beginTabDrag(ghost: TabDragGhost): Promise<void>;
  moveTabDrag(): Promise<void>;
  endTabDrag(): Promise<string | null>;
  onTabDragOver(handler: (over: boolean) => void): () => void;
  onDragDrop(handler: (event: DragDropEvent) => void): () => void;
}

export interface SettingsPlatform {
  readSettings(): Promise<SettingsLoad>;
  writeSettings(patch: SettingsPatch): Promise<Settings>;
  openSettingsFile(): Promise<void>;
  onSettingsChanged(handler: () => void): () => void;
  listUserThemes(): Promise<UserTheme[]>;
  openThemesDir(): Promise<void>;
  onUserThemesChanged(handler: () => void): () => void;
  readMarpThemes(paths: readonly string[]): Promise<MarpThemes>;
  /**
   * 保存だけを行う。
   * デバウンスして呼ぶ。
   */
  setZoom(zoom: number): Promise<void>;
  /**
   * 保存だけを行う。
   * デバウンスして呼ぶ。
   */
  setPanes(panes: Panes): Promise<void>;
  setSplit(split: number): Promise<void>;
}

export interface LifecyclePlatform {
  getBootstrap(): Bootstrap | null;
  ready(): Promise<void>;
  setSession(paths: string[], active: number): Promise<void>;
  setDirty(dirty: boolean): Promise<void>;
  confirmDiscard(): Promise<DiscardChoice>;
  quitApp(): Promise<void>;
  onSaveAndQuit(handler: () => void): () => void;
  onSaveAndClose(handler: () => void): () => void;
  /** 主ウィンドウでは、購読より前に届いていた要求も `handler` へ渡す。 */
  onOpenRequest(handler: (req: OpenRequest) => void): () => void;
  onTrayOpen(handler: () => void): () => void;
  onTrayResume(handler: (requestId: number) => void): () => void;
  reportTrace(marks: TraceMark[]): Promise<void>;
  warmDone(requestId: number, path: string, detail: string, kind?: WarmKind): Promise<number | null>;
  benchInputDone(json: string): Promise<void>;
}

export interface ShellPlatform {
  openExternal(url: string): Promise<void>;
  openLocalFile(path: string): Promise<void>;
  revealInFileManager(path: string): Promise<void>;
  openBundledFile(file: BundledFile): Promise<void>;
  appInfo(): Promise<AppInfo>;
  confirmAction(message: string, confirm: string): Promise<boolean>;
  checkUpdate(): Promise<UpdateInfo | null>;
  /** NOTE: Windows では更新を始めた時点でプロセスが終わり、Promise は解決しない。 */
  installUpdate(): Promise<InstallRefusal>;
  onUpdateAvailable(handler: (info: UpdateInfo) => void): () => void;
}

export interface Platform {
  readonly kind: 'tauri' | 'web';
  readonly files: FilesPlatform;
  readonly explorer: ExplorerPlatform;
  readonly windows: WindowsPlatform;
  readonly settings: SettingsPlatform;
  readonly lifecycle: LifecyclePlatform;
  readonly shell: ShellPlatform;
}
