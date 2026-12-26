import { splitPath } from '@/lib/path';

import type { CoreError, DocumentPayload, SaveResult, WriteRequest } from '../bindings';
import type { FilesPlatform } from '../types';
import { adoptFile, loadFs, loadState, saveFs, saveState } from './store';

export const files: FilesPlatform = {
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

  async allowImageDir(href) {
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

  async inlineImage(src) {
    return src;
  },

  async watchPath() {},

  async unwatchPath() {},

  onFileChanged() {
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

  async pickSavePath(suggested) {
    const base = suggested === null ? 'untitled.md' : splitPath(suggested).name || 'untitled.md';
    const name = globalThis.prompt('保存先のファイル名（dev:web の仮想 FS）', base);
    return name === null || name.trim() === '' ? null : `/virtual/${name.trim()}`;
  },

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
    throw { kind: 'invalid-argument', message: 'dev:web では PDF を直接書き出せない', path: null } satisfies CoreError;
  },

  async printDialog() {
    globalThis.print();
  },
};
