// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { documentStore } from '@/features/document';
import { commandKeys, isCommandListed, runCommand } from '@/lib/commands';
import type { DocumentMeta } from '@/platform';

import { installCommands } from './commands';

const META: DocumentMeta = {
  path: 'C:\\Users\\me\\repos\\marxdown\\README.md',
  eol: 'lf',
  bom: false,
  encoding: 'utf8',
  mtimeMs: 0,
  size: 1024,
  readonly: false,
};

let uninstall: () => void = () => {};

beforeEach(() => {
  documentStore.meta = null;
  uninstall = installCommands();
});

afterEach(() => {
  uninstall();
});

describe('コマンドレジストリ', () => {
  it('同じキーを 2 つのコマンドに割り当てていない', () => {
    const keys = commandKeys().map(({ key }) => key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it('文書を開いていないと、文書に対するコマンドは一覧に出ない', () => {
    expect(isCommandListed('document.reload')).toBe(false);
    expect(isCommandListed('find.open')).toBe(false);
    expect(isCommandListed('preview.zoomIn')).toBe(false);

    expect(isCommandListed('document.open')).toBe(true);
    expect(isCommandListed('settings.open')).toBe(true);
    expect(isCommandListed('app.quit')).toBe(true);
  });

  it('文書を開くと、文書に対するコマンドが一覧に出る', () => {
    documentStore.meta = META;

    expect(isCommandListed('document.reload')).toBe(true);
    expect(isCommandListed('find.open')).toBe(true);
    expect(isCommandListed('preview.zoomIn')).toBe(true);
  });

  /** `F5` は、文書が無くても既定動作を止める必要がある。 */
  it('一覧に出ないコマンドも、実行そのものは妨げられない', () => {
    expect(isCommandListed('document.reload')).toBe(false);
    expect(() => {
      runCommand('document.reload');
    }).not.toThrow();
  });

  it('登録されていない id を実行しても落ちない', () => {
    uninstall();

    expect(() => {
      runCommand('document.open');
    }).not.toThrow();
  });
});
