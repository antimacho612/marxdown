import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentSession, emptySession, type StoredMeta } from './session.svelte';
import { documentStore } from './store.svelte';
import {
  attachEditor,
  detachEditor,
  getDocumentText,
  setDocumentText,
  showDocument,
  type EditorTextPort,
} from './text';

function session(id: number, path: string): DocumentSession {
  return new DocumentSession(id, metaOf(path));
}

function metaOf(path: string): StoredMeta {
  return { path, eol: 'lf', bom: false, encoding: 'utf8', mtimeMs: 0, size: 0, readonly: false };
}

function fakePort(initial: string): EditorTextPort & {
  text: string;
  replace: ReturnType<typeof vi.fn>;
  switched: { key: number; documentId: string }[];
} {
  const port = {
    text: initial,
    read: () => port.text,
    replace: vi.fn((next: string) => {
      port.text = next;
    }),
    sync: vi.fn(),
    revision: () => 0,
    rebase: vi.fn(),
    markUnsaved: vi.fn(),
    replaceLine: vi.fn((line: number, next: string) => {
      const lines = port.text.split('\n');
      lines[line] = next;
      port.text = lines.join('\n');
    }),
    switchTo: vi.fn((key: number, documentId: string, next: string) => {
      port.text = next;
      port.switched.push({ key, documentId });
    }),
    switched: [] as { key: number; documentId: string }[],
    dispose: vi.fn(),
    relabel: vi.fn(),
  };
  return port;
}

beforeEach(() => {
  detachEditor();
  documentStore.session = emptySession();
});

describe('エディターが載っていないあいだ', () => {
  it('渡したテキストをそのまま返す', () => {
    setDocumentText('# a\n');
    expect(getDocumentText()).toBe('# a\n');
  });

  it('何も渡されていなければ空文字', () => {
    expect(getDocumentText()).toBe('');
  });

  it('開き直すと差し替わる', () => {
    setDocumentText('古い');
    setDocumentText('新しい');
    expect(getDocumentText()).toBe('新しい');
  });
});

describe('エディターが載っているあいだ', () => {
  it('エディターの内容が真実になる', () => {
    setDocumentText('読み込んだ内容');
    const port = fakePort(getDocumentText());
    attachEditor(port);

    port.text = '編集した内容';
    expect(getDocumentText()).toBe('編集した内容');
  });

  it('開き直すとエディターの内容も差し替わる', () => {
    setDocumentText('最初');
    const port = fakePort(getDocumentText());
    attachEditor(port);

    setDocumentText('ディスクの最新');
    expect(port.replace).toHaveBeenCalledWith('ディスクの最新');
    expect(getDocumentText()).toBe('ディスクの最新');
  });

  it('二重に持たない', () => {
    setDocumentText('控えとして持っている内容');
    const port = fakePort('マウント前の内容');
    attachEditor(port);

    port.text = 'その後の編集';
    detachEditor();
    expect(getDocumentText()).toBe('その後の編集');
  });

  it('載せた時点で、開いている文書をエディターへ渡す', () => {
    showDocument(session(3, 'C:/work/a.md'), '本文');
    const port = fakePort('');
    attachEditor(port);

    expect(port.text).toBe('本文');
    expect(port.switched).toEqual([{ key: 3, documentId: 'C:/work/a.md' }]);
  });

  it('文書ごとにキーを渡す。同じタブでも別のファイルなら別の文書として渡る', () => {
    const port = fakePort('');
    attachEditor(port);

    const tab = session(1, 'C:/work/a.md');
    showDocument(tab, 'a');
    tab.meta = metaOf('C:/work/b.md');
    showDocument(tab, 'b');

    expect(port.switched).toEqual([
      { key: 0, documentId: '<none>' },
      { key: 1, documentId: 'C:/work/a.md' },
      { key: 1, documentId: 'C:/work/b.md' },
    ]);
  });
});

describe('エディターを外すとき', () => {
  it('外す前の内容を控えへ戻す', () => {
    setDocumentText('最初');
    const port = fakePort('');
    attachEditor(port);
    port.text = '編集後';

    detachEditor();
    expect(getDocumentText()).toBe('編集後');
  });

  it('載っていないときに外しても壊れない', () => {
    setDocumentText('そのまま');
    detachEditor();
    expect(getDocumentText()).toBe('そのまま');
  });
});
