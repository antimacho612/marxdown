import { describe, expect, it } from 'vitest';

import { SETTINGS_SCHEMA, type SettingKey } from '@/platform';

import { buildLayout } from './layout';

const LAYOUT = buildLayout();

function placedKeys(): SettingKey[] {
  return LAYOUT.flatMap((category) =>
    category.entries.filter((entry) => entry.kind === 'field').map((entry) => entry.key),
  );
}

describe('設定 UI の並べ方 (F-CONF-05 / ADR-0011)', () => {
  it('スキーマの全キーが、ちょうど 1 回ずつ置かれている', () => {
    expect(placedKeys().toSorted()).toEqual(Object.keys(SETTINGS_SCHEMA).toSorted());
  });

  it('カテゴリ ID が重複していない', () => {
    const ids = LAYOUT.map((category) => category.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('選択肢の項目は、スキーマの綴りをすべて持っている', () => {
    for (const category of LAYOUT) {
      for (const entry of category.entries) {
        if (entry.kind !== 'field') continue;
        if (entry.widget !== 'select' && entry.widget !== 'radio') continue;

        const schema = SETTINGS_SCHEMA[entry.key];
        expect(schema.kind, entry.key).toBe('enum');
        if (schema.kind !== 'enum') continue;
        expect(Object.keys(entry.labels).toSorted(), entry.key).toEqual(schema.values.toSorted());
      }
    }
  });
});
