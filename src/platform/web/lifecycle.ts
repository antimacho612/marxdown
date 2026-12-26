import type { Bootstrap, DiscardChoice, OpenRequest, WindowRole } from '../bindings';
import type { LifecyclePlatform } from '../types';
import { SAMPLE } from './sample';
import { brokenSettings, previewThemeNow } from './seeds';
import { loadFs, loadState } from './store';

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

let bootstrap: Bootstrap | null = null;

export const lifecycle: LifecyclePlatform = {
  getBootstrap() {
    bootstrap ??= initialBootstrap();
    return bootstrap;
  },

  async ready() {},

  async setSession() {},

  setDirty() {
    return Promise.resolve();
  },

  confirmDiscard() {
    const discard = globalThis.confirm('保存していない変更があります。破棄して開きますか？');
    return Promise.resolve<DiscardChoice>(discard ? 'discard' : 'cancel');
  },

  async quitApp() {
    console.info('[marxdown] quitApp（ブラウザでは何も起きない）');
  },

  onSaveAndQuit() {
    return () => {};
  },

  onSaveAndClose() {
    return () => {};
  },

  onOpenRequest(_handler: (req: OpenRequest) => void) {
    return () => {};
  },

  onTrayOpen() {
    return () => {};
  },

  onTrayResume() {
    return () => {};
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
};
