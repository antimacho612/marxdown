import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { clampSetting, DEFAULT_SETTINGS, isNumericKey, settingChoices, SETTINGS_SCHEMA } from './settings-schema';

function rustDefaults(): Record<string, unknown> {
  const path = fileURLToPath(new URL('../../src-tauri/tests/settings-default.json', import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

describe('設定スキーマ', () => {
  it('既定値が Rust 側の Settings::default() と一致する', () => {
    expect(DEFAULT_SETTINGS).toEqual(rustDefaults());
  });

  it.each([
    ['--mx-content-width', 'preview.maxWidth', 'ch'],
    ['--mx-font-size-content', 'preview.fontSize', 'px'],
    ['--mx-line-height', 'preview.lineHeight', ''],
  ] as const)('%s が %s の既定値と一致する', (property, key, unit) => {
    const tokens = readFileSync(fileURLToPath(new URL('../styles/tokens.css', import.meta.url)), 'utf8');
    const declared = new RegExp(`${property}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim();

    expect(declared).toBe(`${DEFAULT_SETTINGS[key]}${unit}`);
  });

  it('キーの集合が Rust 側と一致する', () => {
    expect(Object.keys(SETTINGS_SCHEMA).toSorted()).toEqual(Object.keys(rustDefaults()).toSorted());
  });

  it('数値の既定値が許容範囲の中にある', () => {
    for (const [key, entry] of Object.entries(SETTINGS_SCHEMA)) {
      if (entry.kind !== 'number') continue;
      expect(entry.min, key).toBeLessThanOrEqual(entry.default);
      expect(entry.default, key).toBeLessThanOrEqual(entry.max);
    }
  });

  it('数値のキーだけが範囲を持つ', () => {
    for (const key of Object.keys(SETTINGS_SCHEMA)) {
      expect(isNumericKey(key as keyof typeof SETTINGS_SCHEMA), key).toBe(
        SETTINGS_SCHEMA[key as keyof typeof SETTINGS_SCHEMA].kind === 'number',
      );
    }
  });

  it('選択肢を持つのは enum のキーだけ', () => {
    expect(settingChoices('theme')).toEqual(['system', 'light', 'dark']);
    expect(settingChoices('editor.fontSize')).toEqual([]);
  });

  it('有限でない数値は既定値になる', () => {
    expect(clampSetting('preview.fontSize', Number.NaN)).toBe(DEFAULT_SETTINGS['preview.fontSize']);
    expect(clampSetting('preview.maxWidth', Number.POSITIVE_INFINITY)).toBe(DEFAULT_SETTINGS['preview.maxWidth']);
  });

  it('範囲を外れた数値は端に寄る', () => {
    expect(clampSetting('preview.maxWidth', 9999)).toBe(200);
    expect(clampSetting('preview.maxWidth', 0)).toBe(20);
  });

  it('配列の既定値はスキーマと別の実体である', () => {
    expect(DEFAULT_SETTINGS['editor.rulers']).not.toBe(SETTINGS_SCHEMA['editor.rulers'].default);
  });
});
