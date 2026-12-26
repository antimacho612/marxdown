import { splitPath } from '@/lib/path';

import { DEFAULT_SETTINGS, type Settings } from './settings-schema';
import {
  DEFAULT_PANES,
  SPLIT_DEFAULT,
  type Bootstrap,
  type CoreError,
  type DiscardChoice,
  type DocumentPayload,
  type MarpThemes,
  type OpenRequest,
  type Panes,
  type Platform,
  type RecentEntry,
  type SaveResult,
  type SettingsProblem,
  type UpdateInfo,
  type UserTheme,
  type WindowRole,
  type WriteRequest,
} from './types';

function unsupported(): { kind: 'io'; message: string } {
  return { kind: 'io', message: 'dev:web の仮想 FS では扱えない' };
}

const STORE_KEY = 'marxdown:web-fs';
const STATE_KEY = 'marxdown:web-state';

interface VirtualFile {
  content: string;
  mtimeMs: number;
}

function loadFs(): Record<string, VirtualFile> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, VirtualFile>;
  } catch {
    return {};
  }
}

function saveFs(fs: Record<string, VirtualFile>): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(fs));
  } catch {
    // 容量を超えたときは保存しない。
  }
}

interface WebState {
  recent: RecentEntry[];
  zoom: number;
  panes: Panes;
  split: number;
  settings: Settings;
  userThemes: UserTheme[];
}

function loadState(): WebState {
  try {
    const raw = JSON.parse(localStorage.getItem(STATE_KEY) ?? '{}') as Partial<WebState>;
    return {
      recent: raw.recent ?? [],
      zoom: raw.zoom ?? 1,
      panes: { ...DEFAULT_PANES, ...raw.panes },
      split: raw.split ?? SPLIT_DEFAULT,
      settings: { ...DEFAULT_SETTINGS, ...raw.settings },
      userThemes: raw.userThemes ?? [],
    };
  } catch {
    return {
      recent: [],
      zoom: 1,
      panes: DEFAULT_PANES,
      split: SPLIT_DEFAULT,
      settings: DEFAULT_SETTINGS,
      userThemes: [],
    };
  }
}

function saveState(state: WebState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // 容量を超えたときは保存しない。
  }
}

/* eslint-disable unicorn/no-incorrect-template-string-interpolation */
const SAMPLE = `# Marxdown — dev:web

Tauri を起動せずに UI を反復するためのモック環境。ファイル I/O は
\`localStorage\` 上の仮想 FS に置き換わっている。

## 確認できること

- Markdown パイプライン
- プレビューのタイポグラフィとテーマ
- 段階的描画

## 確認できないこと

- 起動時間（WebView2 の初期化が無い）
- 単一インスタンスの argv 転送
- EOL / BOM の保持

\`\`\`ts
const platform: Platform = import.meta.env.DEV ? webPlatform : tauriPlatform
\`\`\`

> Platform 層があることで、この 2 つは同じ Domain 層から使える。

## GitHub 由来の拡張記法

> [!NOTE]
> GitHub Alerts は 5 種類ある。

> [!TIP]
> 色とアイコンの確認用。

> [!IMPORTANT]
> 重要。

> [!WARNING]
> 警告。

> [!CAUTION]
> 危険。

- [x] タスクリスト（チェック済み）
- [ ] タスクリスト（未チェック）
  - [ ] ネストしたタスク
- 普通の箇条書きと混ざった場合

脚注はこう書く[^note]。

[^note]: 本文の末尾にまとまって出る。

## 表（F-EDIT-11）

| 記法 | 対応 | 備考 |
| --- | --- | --- |
| GFM のテーブル | 済 | Tab でセル移動、Shift+Alt+F で整形 |
| 日本語の列 | 済 | 全角を 2 桁として揃える |

## 追加記法（既定 OFF）

設定で有効にするまで、下の記法は素のテキストのまま残る。

H~2~O / x^2^ / ==マーカー== / ++挿入++

用語
: 定義リストの説明

## 数式（F-VIEW-13）

インラインは $E = mc^2$ のように書く。$5 と $10 は数式にならない。

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

$$
\\begin{aligned}
a &= b + c \\\\
  &= d
\\end{aligned}
$$

## Mermaid（F-VIEW-12）

\`\`\`mermaid
flowchart LR
  A[Markdown] --> B[markdown-it]
  B --> C[DOMPurify]
  C --> D[DOM]
\`\`\`

描けない記述はコードブロックとして残る。

\`\`\`mermaid
これは Mermaid の記法ではない
\`\`\`
`;
/* eslint-enable unicorn/no-incorrect-template-string-interpolation */

async function adoptFile(file: File): Promise<string | null> {
  const path = `/virtual/${file.name}`;
  try {
    const fs = loadFs();
    fs[path] = { content: await file.text(), mtimeMs: file.lastModified };
    saveFs(fs);
    return path;
  } catch {
    return null;
  }
}

function initialBootstrap(): Bootstrap {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  const path = params.get('file') ?? '/virtual/welcome.md';
  const fs = loadFs();
  const existing = fs[path];
  const content = existing?.content ?? SAMPLE;
  const state = loadState();

  const empty = params.has('welcome');

  const role: WindowRole = params.has('satellite') ? 'satellite' : 'main';

  return {
    version: 1,
    platform: browserPlatform(params),
    role,
    transfer: null,
    document: empty
      ? null
      : {
          path,
          content,
          eol: 'lf',
          bom: false,
          encoding: 'utf8',
          mtimeMs: existing?.mtimeMs ?? Date.now(),
          size: new TextEncoder().encode(content).length,
          readonly: false,
        },
    documentError: null,
    mode: (params.get('mode') as Bootstrap['mode']) ?? null,
    benchInput: params.has('benchInput'),
    trace: { enabled: params.has('trace'), t0EpochMs: Date.now() },
    pendingPaths: [],
    session: [],
    sessionActive: 0,
    workspaceRoot: null,
    unknownArgs: [],
    recent: state.recent,
    zoom: state.zoom,
    panes: params.has('rightPane') ? { ...state.panes, right: { ...state.panes.right, open: true } } : state.panes,
    split: state.split,
    settings: state.settings,
    settingsError: brokenSettings(),
    previewTheme: previewThemeNow(state),
  };
}

function browserPlatform(params: URLSearchParams): Bootstrap['platform'] {
  const requested = params.get('platform');
  if (requested === 'windows' || requested === 'macos' || requested === 'linux') return requested;
  const agent = navigator.userAgent;
  if (agent.includes('Mac')) return 'macos';
  if (agent.includes('Linux')) return 'linux';
  return 'windows';
}

function previewThemeNow(state: WebState): UserTheme | null {
  const id = state.settings['preview.theme'];
  if (id === 'default') return null;

  return userThemesNow().find((theme) => theme.id === id) ?? null;
}

function userThemesNow(): UserTheme[] {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  if (params.get('userTheme') === 'escape') return [ESCAPING_USER_THEME];
  if (params.has('userTheme')) return [SAMPLE_USER_THEME];
  return loadState().userThemes;
}

function fakeUpdate(): UpdateInfo | null {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  if (!params.has('update')) return null;
  return { version: '9.9.9', notesUrl: 'https://github.com/antimacho612/marxdown/releases' };
}

const SAMPLE_USER_THEME: UserTheme = {
  id: 'dracula',
  declarations: `color-scheme: dark;
--mx-color-bg: #12121a;
--mx-color-code-string: #f1fa8c;
h1 { border-bottom: 2px dashed currentColor }
`,
};

const ESCAPING_USER_THEME: UserTheme = {
  id: 'escaping',
  declarations: `--mx-color-bg: #101010;
}
.mx-titlebar { display: none }
`,
};

const BROKEN_SETTINGS_SAMPLE: SettingsProblem = {
  path: '/virtual/settings.json',
  message: 'expected `,` or `}` at line 3 column 1',
};

function brokenSettings(): SettingsProblem | null {
  const params = new URLSearchParams(globalThis.location?.search ?? '');
  return params.has('brokenSettings') ? BROKEN_SETTINGS_SAMPLE : null;
}

let bootstrap: Bootstrap | null = null;

export const webPlatform: Platform = {
  kind: 'web',

  getBootstrap() {
    bootstrap ??= initialBootstrap();
    return bootstrap;
  },

  async readDocument(path, encoding): Promise<DocumentPayload> {
    const fs = loadFs();
    const file = fs[path];
    if (!file) throw { kind: 'not-found', message: path };
    return {
      path,
      content: file.content,
      eol: 'lf',
      bom: false,
      encoding: encoding ?? 'utf8',
      mtimeMs: file.mtimeMs,
      size: new TextEncoder().encode(file.content).length,
      readonly: false,
    };
  },

  async writeDocument(req: WriteRequest): Promise<SaveResult> {
    const fs = loadFs();
    const existing = fs[req.path];
    if (existing && existing.mtimeMs !== req.expectedMtimeMs) {
      return { status: 'conflict', diskMtimeMs: existing.mtimeMs };
    }
    const mtimeMs = Date.now();
    fs[req.path] = { content: req.content, mtimeMs };
    saveFs(fs);
    return { status: 'saved', mtimeMs, size: new TextEncoder().encode(req.content).length };
  },

  async resolveAsset(href) {
    return href;
  },

  async writeAsset(documentPath, extension) {
    const name = documentPath.split('/').pop() ?? 'untitled.md';
    const dir = loadState()
      .settings['editor.pasteImage.directory'].replaceAll('${documentFileName}', name)
      .replaceAll('${documentBaseName}', name.replace(/\.[^.]*$/u, ''))
      .split(/[/\\]/u)
      .filter((part) => part !== '' && part !== '.')
      .join('/');
    const file = `paste-${String(Date.now())}.${extension}`;
    return dir === '' ? file : `${dir}/${file}`;
  },

  async allowImageDir(href) {
    return href;
  },

  async listDir() {
    return [];
  },

  async listFiles() {
    return { files: [], truncated: false };
  },

  async listTree() {
    return { name: '', nodes: [], truncated: false };
  },

  async watchTree() {},

  onDirChanged() {
    return () => {};
  },

  async createEntry() {
    throw unsupported();
  },

  async renameEntry() {
    throw unsupported();
  },

  async moveEntries() {
    throw unsupported();
  },

  async copyEntries() {
    throw unsupported();
  },

  async trashEntries() {
    throw unsupported();
  },

  async importDropped() {
    throw unsupported();
  },

  async openDroppedFolder() {
    throw unsupported();
  },

  onEntriesMoved() {
    return () => {};
  },

  onEntriesRemoved() {
    return () => {};
  },

  async confirmAction(message) {
    return globalThis.confirm(message);
  },

  async setSession() {},

  async pushRecent(path) {
    const state = loadState();
    state.recent = [{ path, openedAtMs: Date.now() }, ...state.recent.filter((e) => e.path !== path)].slice(0, 20);
    saveState(state);
    return state.recent;
  },

  async removeRecent(path) {
    const state = loadState();
    state.recent = state.recent.filter((e) => e.path !== path);
    saveState(state);
    return state.recent;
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

  async listUserThemes() {
    return userThemesNow();
  },

  async readMarpThemes(paths): Promise<MarpThemes> {
    const fs = loadFs();
    return {
      themes: paths.flatMap((path) => (fs[path] ? [{ path, css: fs[path].content }] : [])),
      problems: paths.flatMap((path) => (fs[path] ? [] : [{ path, kind: 'missing' as const }])),
    };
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

  async pickFile() {
    return new Promise<string | null>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.md,.markdown,text/markdown';
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        if (!file) {
          resolve(null);
          return;
        }
        void adoptFile(file).then(resolve);
      });
      input.click();
    });
  },

  async pickFolder() {
    const name = globalThis.prompt('開くフォルダ名（dev:web の仮想 FS）', 'virtual');
    return name === null || name.trim() === '' ? null : `/${name.trim()}`;
  },

  async pickSavePath(suggested) {
    const base = suggested === null ? 'untitled.md' : splitPath(suggested).name || 'untitled.md';
    const name = globalThis.prompt('保存先のファイル名（dev:web の仮想 FS）', base);
    return name === null || name.trim() === '' ? null : `/virtual/${name.trim()}`;
  },

  async exportHtml(html, suggested) {
    const name = `${(suggested === null ? 'untitled' : splitPath(suggested).name).replace(/\.[^.]*$/, '')}.html`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
    return name;
  },

  async exportPdf() {
    throw { kind: 'invalid-argument', message: 'dev:web では PDF を直接書き出せない' } satisfies CoreError;
  },

  async printDialog() {
    globalThis.print();
  },

  async inlineImage(src) {
    return src;
  },

  setDirty() {
    return Promise.resolve();
  },

  confirmDiscard() {
    const discard = globalThis.confirm('保存していない変更があります。破棄して開きますか？');
    return Promise.resolve<DiscardChoice>(discard ? 'discard' : 'cancel');
  },

  onSaveAndQuit() {
    return () => {};
  },

  onSaveAndClose() {
    return () => {};
  },

  async watchPath() {},

  async unwatchPath() {},

  onFileChanged() {
    return () => {};
  },

  onSettingsChanged() {
    return () => {};
  },

  onDragDrop(handler) {
    const onOver = (e: DragEvent) => {
      e.preventDefault();
      handler({ type: 'over', x: e.clientX, y: e.clientY });
    };
    const onLeave = () => handler({ type: 'leave' });
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])];
      void Promise.all(files.map(adoptFile)).then((paths) => {
        handler({ type: 'drop', paths: paths.filter((p): p is string => p !== null), x: e.clientX, y: e.clientY });
        return paths;
      });
    };

    globalThis.addEventListener('dragover', onOver);
    globalThis.addEventListener('dragleave', onLeave);
    globalThis.addEventListener('drop', onDrop);

    return () => {
      globalThis.removeEventListener('dragover', onOver);
      globalThis.removeEventListener('dragleave', onLeave);
      globalThis.removeEventListener('drop', onDrop);
    };
  },

  async minimizeWindow() {},

  async toggleMaximizeWindow() {},

  async closeWindow() {},

  async openSatellite() {
    console.info('[marxdown] openSatellite（ブラウザでは何も起きない）');
  },

  async stashTransfer() {
    return 0;
  },

  async takeTransfer() {
    return null;
  },

  // NOTE: 成功として扱うと、呼び出し側が元のタブを閉じる。
  async sendTabToWindow(target) {
    throw { kind: 'not-found', message: target };
  },

  onTabArrive() {
    return () => {};
  },

  async beginTabDrag() {},

  async moveTabDrag() {},

  async endTabDrag() {
    return null;
  },

  onTabDragOver() {
    return () => {};
  },

  async quitApp() {
    console.info('[marxdown] quitApp（ブラウザでは何も起きない）');
  },

  onTrayOpen() {
    return () => {};
  },

  onTrayResume() {
    return () => {};
  },

  async isWindowMaximized() {
    return false;
  },

  onWindowMaximizedChanged() {
    return () => {};
  },

  async setSnapLayoutsTarget() {},

  onMaximizeHoverChanged() {
    return () => {};
  },

  async ready() {
    return [];
  },

  async reportTrace(marks) {
    console.info('[marxdown] trace', marks);
  },

  async warmDone() {
    return null;
  },

  async benchInputDone(json) {
    console.info('[marxdown] benchInputDone', JSON.parse(json));
  },

  async openExternal(url) {
    globalThis.open(url, '_blank', 'noopener,noreferrer');
  },

  async checkUpdate() {
    return fakeUpdate();
  },

  async installUpdate() {
    console.info('[marxdown] installUpdate（ブラウザでは何も起きない）');
    return 'up-to-date';
  },

  onUpdateAvailable(handler) {
    const info = fakeUpdate();
    if (info) setTimeout(() => handler(info), 1000);
    return () => {};
  },

  async appInfo() {
    return { version: '0.0.0-web', os: 'ブラウザ', webview: null };
  },

  async openBundledFile(file) {
    console.info('[marxdown] openBundledFile', file);
  },

  async openLocalFile(path) {
    console.info('[marxdown] openLocalFile', path);
  },

  async revealInFileManager() {},

  onOpenRequest(_handler: (req: OpenRequest) => void) {
    return () => {};
  },
};
