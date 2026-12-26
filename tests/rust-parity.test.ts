import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { nameProblem } from '@/features/workspace/lazy/name';
import { DEFAULT_PANES, SPLIT_DEFAULT, SPLIT_MAX, SPLIT_MIN } from '@/platform';
import { SETTINGS_SCHEMA } from '@/platform/settings-schema';

import { PANE_WIDTH_DEFAULT, PANE_WIDTH_MAX, PANE_WIDTH_MIN } from '../src/features/panes/panes';
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN } from '../src/features/preview/zoom';

function read(path: string): string {
  return readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
}

function constant(source: string, name: string): string {
  const value = new RegExp(`const ${name}: [^=]+=\\s*([^;]+);`).exec(source)?.[1];
  if (value === undefined) throw new Error(`${name} が見つからない`);
  return value;
}

function numbers(source: string, name: string): number[] {
  return Array.from(constant(source, name).matchAll(/-?\d+(?:\.\d+)?/g), ([value]) => Number(value));
}

const STORE = read('src-tauri/src/store.rs');
const SCHEMA = read('src-tauri/src/settings/schema.rs');
const GLOB = read('src-tauri/src/glob.rs');
const FSOPS = read('src-tauri/src/fsops.rs');

describe('Rust 側と同じ値を持つ定数', () => {
  it.each([
    ['ZOOM_MIN', ZOOM_MIN],
    ['ZOOM_MAX', ZOOM_MAX],
    ['ZOOM_DEFAULT', ZOOM_DEFAULT],
    ['PANE_WIDTH_DEFAULT', PANE_WIDTH_DEFAULT],
    ['PANE_WIDTH_DEFAULT', DEFAULT_PANES.left.width],
    ['PANE_WIDTH_DEFAULT', DEFAULT_PANES.right.width],
    ['PANE_WIDTH_MIN', PANE_WIDTH_MIN],
    ['PANE_WIDTH_MAX', PANE_WIDTH_MAX],
    ['SPLIT_DEFAULT', SPLIT_DEFAULT],
    ['SPLIT_MIN', SPLIT_MIN],
    ['SPLIT_MAX', SPLIT_MAX],
  ])('store.rs の %s', (name, value) => {
    expect(numbers(STORE, name)).toEqual([value]);
  });

  it('数値の設定の許容範囲', () => {
    const ranges = new Map(
      Array.from(SCHEMA.matchAll(/take_(?:number|int)\(\s*&mut map,\s*(KEY_\w+),\s*(\w+_RANGE)/g), ([, key, range]) => [
        JSON.parse(constant(SCHEMA, key ?? '')) as string,
        numbers(SCHEMA, range ?? ''),
      ]),
    );
    const expected = Object.entries(SETTINGS_SCHEMA).flatMap(([key, entry]) =>
      entry.kind === 'number' ? [[key, [entry.min, entry.max]] as const] : [],
    );

    expect(Object.fromEntries(ranges)).toEqual(Object.fromEntries(expected));
  });

  it('配列の設定の上限', () => {
    const rulers = SETTINGS_SCHEMA['editor.rulers'];
    const exclude = SETTINGS_SCHEMA['explorer.exclude'];
    const locales = SETTINGS_SCHEMA['editor.wordSegmenterLocales'];
    const themes = SETTINGS_SCHEMA['marp.themes'];

    expect([rulers.min, rulers.max]).toEqual(numbers(SCHEMA, 'RULER_RANGE'));
    expect([rulers.maxLength]).toEqual(numbers(SCHEMA, 'RULERS_MAX'));
    expect([exclude.maxLength]).toEqual(numbers(GLOB, 'MAX_PATTERNS'));
    expect([exclude.maxItemLength]).toEqual(numbers(GLOB, 'MAX_PATTERN_LEN'));
    expect([locales.maxLength]).toEqual(numbers(SCHEMA, 'WORD_SEGMENTER_LOCALES_MAX'));
    expect([locales.maxItemLength]).toEqual(numbers(SCHEMA, 'LOCALE_TAG_MAX_LEN'));
    expect([themes.maxLength]).toEqual(numbers(SCHEMA, 'MARP_THEMES_MAX'));
    expect([themes.maxItemLength]).toEqual(numbers(SCHEMA, 'MARP_THEME_PATH_MAX_LEN'));
  });

  it('ファイル名に使えない文字と予約名', () => {
    const forbidden = Array.from(constant(FSOPS, 'WINDOWS_FORBIDDEN').matchAll(/'(\\?.)'/g), ([, char]) =>
      char?.at(-1),
    );
    const reserved = Array.from(constant(FSOPS, 'WINDOWS_RESERVED').matchAll(/"(\w+)"/g), ([, name]) => name);

    expect(forbidden).toHaveLength(9);
    expect(reserved).toHaveLength(22);
    for (const char of forbidden) expect(nameProblem(`a${char}b`, []), char).toBe('chars');
    for (const name of reserved) expect(nameProblem(`${name}.md`, []), name).toBe('reserved');
  });

  it('ドラッグ中のタブの最大幅', () => {
    const rem = /max-width: ([\d.]+)rem/.exec(read('src/features/workspace/TabStrip.svelte'))?.[1];
    expect(numbers(read('src-tauri/src/drag_ghost.rs'), 'MAX_TEXT_WIDTH')).toEqual([Number(rem) * 16]);
  });
});

describe('wry や tao と共有するクレート', () => {
  it.each(['webview2-com', 'windows'])('%s は 1 つの版だけに解決される', (name) => {
    const versions = read('src-tauri/Cargo.lock').match(new RegExp(`^name = "${name}"$`, 'gm'));
    expect(versions).toHaveLength(1);
  });
});
