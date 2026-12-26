import type { Panes, RecentEntry, Settings, UserTheme } from '../bindings';
import { DEFAULT_SETTINGS } from '../settings-schema';
import { DEFAULT_PANES, SPLIT_DEFAULT } from '../types';

const STORE_KEY = 'marxdown:web-fs';
const STATE_KEY = 'marxdown:web-state';

interface VirtualFile {
  content: string;
  mtimeMs: number;
}

export function loadFs(): Record<string, VirtualFile> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, VirtualFile>;
  } catch {
    return {};
  }
}

export function saveFs(fs: Record<string, VirtualFile>): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(fs));
  } catch {
    // 容量を超えたときは保存しない。
  }
}

export interface WebState {
  recent: RecentEntry[];
  zoom: number;
  panes: Panes;
  split: number;
  settings: Settings;
  userThemes: UserTheme[];
}

export function loadState(): WebState {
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

export function saveState(state: WebState): void {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    // 容量を超えたときは保存しない。
  }
}

export async function adoptFile(file: File): Promise<string | null> {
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
