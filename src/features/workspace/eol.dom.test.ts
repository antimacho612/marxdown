// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import type { DocumentMeta } from '@/platform';

import { stubPlatform } from '../../../tests/platform';
import { shown } from './shown.svelte';
import { restoreUnsaved } from './text';

const META: DocumentMeta = {
  path: 'C:/notes/a.md',
  eol: 'lf',
  bom: false,
  encoding: 'utf8',
  mtimeMs: 1000,
  size: 10,
  readonly: false,
};

beforeEach(() => {
  stubPlatform({ lifecycle: { setDirty: () => Promise.resolve() } });
  shown.session.meta = { ...META };
  shown.session.eolOverride = null;
  shown.session.textDirty = false;
});

describe('EOL の変換', () => {
  it('押すと行き先へ変わり、未保存の変更になる', () => {
    expect(shown.session.eol).toBe('lf');
    expect(shown.session.nextEol).toBe('crlf');

    shown.session.toggleEol();

    expect(shown.session.eol).toBe('crlf');
    expect(shown.session.isDirty).toBe(true);
    expect(shown.session.meta?.eol).toBe('lf');
  });

  it('元に戻すと、未保存の変更でもなくなる', () => {
    shown.session.toggleEol();
    shown.session.toggleEol();

    expect(shown.session.eol).toBe('lf');
    expect(shown.session.eolOverride).toBeNull();
    expect(shown.session.isDirty).toBe(false);
  });

  it('打鍵して Undo で戻しても、変換の希望は残る', () => {
    shown.session.toggleEol();

    shown.session.textDirty = true;
    shown.session.textDirty = false;

    expect(shown.session.eolOverride).toBe('crlf');
    expect(shown.session.isDirty).toBe(true);
  });

  it('本文だけがダーティなら、EOL は関係しない', () => {
    shown.session.textDirty = true;
    expect(shown.session.isDirty).toBe(true);

    shown.session.textDirty = false;
    expect(shown.session.isDirty).toBe(false);
  });

  it('ディスクと一致したら希望も落とす', () => {
    shown.session.toggleEol();
    restoreUnsaved(shown.session, { textDirty: false, eolOverride: null });

    expect(shown.session.eolOverride).toBeNull();
    expect(shown.session.isDirty).toBe(false);
  });

  it('何も開いていなければ何もしない', () => {
    shown.session.meta = null;

    expect(shown.session.eol).toBeNull();
    expect(shown.session.nextEol).toBeNull();

    shown.session.toggleEol();

    expect(shown.session.eolOverride).toBeNull();
    expect(shown.session.isDirty).toBe(false);
  });
});
