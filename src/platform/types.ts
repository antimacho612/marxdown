/** `src-tauri/src/` の serde の定義と 1 対 1 で対応する。 */
import type { Settings, SettingsPatch } from './settings-schema';

export type Eol = 'lf' | 'crlf';

export type Encoding = 'utf8' | 'utf16-le' | 'utf16-be' | 'shift-jis' | 'euc-jp';

export type ViewMode = 'preview' | 'edit' | 'split';

export type WindowRole = 'main' | 'satellite';

export type OsPlatform = 'windows' | 'macos' | 'linux';

export type DiscardChoice = 'save' | 'discard' | 'cancel';

export interface DocumentMeta {
  path: string;
  eol: Eol;
  bom: boolean;
  encoding: Encoding;
  mtimeMs: number;
  size: number;
  readonly: boolean;
}

export interface DirEntry {
  name: string;
  path: string;
  dir: boolean;
}

export interface TreeNode {
  name: string;
  dir: boolean;
  children: TreeNode[];
}

export interface DirTree {
  name: string;
  nodes: TreeNode[];
  truncated: boolean;
}

export interface Moved {
  from: string;
  to: string;
}

export interface EntriesMoved {
  moves: Moved[];
  recent: RecentEntry[];
}

export interface EntriesRemoved {
  paths: string[];
  recent: RecentEntry[];
}

export interface FileList {
  files: string[];
  truncated: boolean;
}

export interface DocumentPayload extends DocumentMeta {
  content: string;
}

export interface WriteRequest {
  path: string;
  content: string;
  eol: Eol;
  /** 変わっていない行の改行を引き継ぐ元のファイル。`null` なら全体を `eol` に揃える。 */
  eolSource: string | null;
  bom: boolean;
  encoding: Encoding;
  /** `null` は新規ファイルを表す。 */
  expectedMtimeMs: number | null;
}

export type SaveResult =
  { status: 'saved'; mtimeMs: number; size: number } | { status: 'conflict'; diskMtimeMs: number };

export interface CoreError {
  kind:
    | 'not-found'
    | 'permission-denied'
    | 'out-of-scope'
    | 'too-large'
    | 'binary'
    | 'conflict'
    | 'already-exists'
    | 'invalid-argument'
    | 'settings-broken'
    | 'io';
  message: string;
  /** symlink を解決した後のパス。 */
  path?: string | null;
}

export interface PaneState {
  open: boolean;
  width: number;
}

export interface Panes {
  left: PaneState;
  right: PaneState;
}

export const DEFAULT_PANES: Panes = {
  left: { open: false, width: 240 },
  right: { open: false, width: 240 },
};

export const SPLIT_DEFAULT = 0.5;
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;

export interface SettingsProblem {
  path: string;
  message: string;
}

export interface SettingsLoad {
  values: Settings;
  broken: SettingsProblem | null;
}

export type MarpThemeProblemKind = 'not-absolute' | 'missing' | 'not-css' | 'too-large' | 'too-many' | 'unreadable';

export interface MarpThemes {
  themes: { path: string; css: string }[];
  problems: { path: string; kind: MarpThemeProblemKind }[];
}

export interface UserTheme {
  id: string;
  declarations: string;
}

export type FileChangeKind = 'modified' | 'removed';

export interface FileChange {
  path: string;
  mtimeMs: number;
  kind: FileChangeKind;
}

export interface TraceConfig {
  enabled: boolean;
  t0EpochMs: number;
}

export interface BootstrapDocument extends DocumentMeta {
  /** 256KB を超えるファイルでは `null`。 */
  content: string | null;
}

export interface BootstrapError {
  path: string;
  kind: CoreError['kind'];
  message: string;
}

export interface RecentEntry {
  path: string;
  openedAtMs: number;
}

export interface Bootstrap {
  version: number;
  platform: OsPlatform;
  role: WindowRole;
  /** 本文は大きくなるため、bootstrap には ID だけを載せる。 */
  transfer: number | null;
  document: BootstrapDocument | null;
  documentError: BootstrapError | null;
  mode: ViewMode | null;
  benchInput: boolean;
  trace: TraceConfig | null;
  pendingPaths: string[];
  session: string[];
  sessionActive: number;
  workspaceRoot: string | null;
  unknownArgs: string[];
  recent: RecentEntry[];
  zoom: number;
  panes: Panes;
  split: number;
  settings: Settings;
  settingsError: SettingsProblem | null;
  previewTheme: UserTheme | null;
}

export interface OpenRequest {
  requestId: number;
  paths: string[];
  mode: ViewMode | null;
  trace: boolean;
}

export const MAIN_WINDOW = 'main';

export interface TabArrival {
  paths: string[];
  transfer: number | null;
}

export type Rgb = [number, number, number];

export interface TabDragGhost {
  label: string;
  colors: { background: Rgb; foreground: Rgb; border: Rgb };
}

export interface TraceMark {
  id: string;
  atMs: number;
  note?: string;
}

/** NOTE: WebView の `DataTransfer` からはファイルの絶対パスを取得できない。 */
export type DragDropEvent =
  { type: 'over'; x: number; y: number } | { type: 'drop'; paths: string[]; x: number; y: number } | { type: 'leave' };

export type WarmKind = 'warm' | 'tray-resume';

export interface UpdateInfo {
  version: string;
  notesUrl: string;
}

export type InstallRefusal = 'dirty' | 'up-to-date';

export interface AppInfo {
  version: string;
  os: string;
  webview: string | null;
}

/** NOTE: 任意のファイルを既定のアプリで開く経路を作らないため、パスではなく種類で指定する（ADR-0006）。 */
export type BundledFile = 'license' | 'thirdPartyNotices';

export interface Platform {
  readonly kind: 'tauri' | 'web';
  getBootstrap(): Bootstrap | null;
  readDocument(path: string, encoding?: Encoding): Promise<DocumentPayload>;
  writeDocument(req: WriteRequest): Promise<SaveResult>;
  resolveAsset(href: string, baseDir: string): Promise<string>;
  writeAsset(documentPath: string, extension: string, data: Uint8Array): Promise<string>;
  allowImageDir(href: string, baseDir: string): Promise<string>;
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
  openDroppedFolder(path: string): Promise<string>;
  onEntriesMoved(handler: (event: EntriesMoved) => void): () => void;
  onEntriesRemoved(handler: (event: EntriesRemoved) => void): () => void;
  confirmAction(message: string, confirm: string): Promise<boolean>;
  setSession(paths: string[], active: number): Promise<void>;
  pushRecent(path: string): Promise<RecentEntry[]>;
  removeRecent(path: string): Promise<RecentEntry[]>;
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
  pickFile(): Promise<string | null>;
  pickFolder(): Promise<string | null>;
  pickSavePath(suggested: string | null): Promise<string | null>;
  exportHtml(html: string, suggested: string | null): Promise<string | null>;
  /** macOS では `invalid-argument` で失敗する。 */
  exportPdf(suggested: string | null): Promise<string | null>;
  printDialog(): Promise<void>;
  inlineImage(src: string): Promise<string>;
  setDirty(dirty: boolean): Promise<void>;
  confirmDiscard(): Promise<DiscardChoice>;
  readSettings(): Promise<SettingsLoad>;
  writeSettings(patch: SettingsPatch): Promise<Settings>;
  openSettingsFile(): Promise<void>;
  listUserThemes(): Promise<UserTheme[]>;

  openThemesDir(): Promise<void>;

  onUserThemesChanged(handler: () => void): () => void;
  readMarpThemes(paths: readonly string[]): Promise<MarpThemes>;
  watchPath(path: string): Promise<void>;
  unwatchPath(path: string): Promise<void>;
  onFileChanged(handler: (change: FileChange) => void): () => void;
  onSettingsChanged(handler: () => void): () => void;
  onDragDrop(handler: (event: DragDropEvent) => void): () => void;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  openSatellite(options?: {
    paths?: string[];
    mode?: ViewMode;
    transfer?: number;
    position?: { x: number; y: number };
  }): Promise<void>;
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
  quitApp(): Promise<void>;
  onTrayOpen(handler: () => void): () => void;
  isWindowMaximized(): Promise<boolean>;
  onWindowMaximizedChanged(handler: (maximized: boolean) => void): () => void;
  setSnapLayoutsTarget(rect: { x: number; y: number; width: number; height: number }): Promise<void>;
  onMaximizeHoverChanged(handler: (hovered: boolean) => void): () => void;
  ready(): Promise<void>;
  reportTrace(marks: TraceMark[]): Promise<void>;
  warmDone(requestId: number, path: string, detail: string, kind?: WarmKind): Promise<number | null>;
  benchInputDone(json: string): Promise<void>;
  onSaveAndQuit(handler: () => void): () => void;
  onSaveAndClose(handler: () => void): () => void;
  onTrayResume(handler: (requestId: number) => void): () => void;
  openExternal(url: string): Promise<void>;
  checkUpdate(): Promise<UpdateInfo | null>;
  /** NOTE: Windows では更新を始めた時点でプロセスが終わり、Promise は解決しない。 */
  installUpdate(): Promise<InstallRefusal>;
  onUpdateAvailable(handler: (info: UpdateInfo) => void): () => void;
  appInfo(): Promise<AppInfo>;
  openBundledFile(file: BundledFile): Promise<void>;
  openLocalFile(path: string): Promise<void>;
  revealInFileManager(path: string): Promise<void>;
  /** 主ウィンドウでは、購読より前に届いていた要求も `handler` へ渡す。 */
  onOpenRequest(handler: (req: OpenRequest) => void): () => void;
}
