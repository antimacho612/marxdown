import type { Ruler, Settings } from './bindings';
import { SETTINGS_SCHEMA } from './settings-table';

interface EnumEntry<V extends string> {
  kind: 'enum';
  values: readonly V[];
  default: V;
}

interface NumberEntry {
  kind: 'number';
  default: number;
  min: number;
  max: number;
}

interface BooleanEntry {
  kind: 'boolean';
  default: boolean;
}

interface StringEntry {
  kind: 'string';
  default: string;
}

interface RulerListEntry {
  kind: 'ruler[]';
  default: readonly Ruler[];
  min: number;
  max: number;
  maxLength: number;
}

interface StringListEntry {
  kind: 'string[]';
  default: readonly string[];
  maxLength: number;
  maxItemLength: number;
}

/** NOTE: 選択肢ごとに分配されないよう、`V` を組にして比べる。 */
type EntryOf<V> = [V] extends [boolean]
  ? BooleanEntry
  : [V] extends [number]
    ? NumberEntry
    : [V] extends [string]
      ? string extends V
        ? StringEntry
        : EnumEntry<V>
      : [V] extends [string[]]
        ? StringListEntry
        : RulerListEntry;

export type SettingsSchema = { readonly [K in keyof Settings]: EntryOf<Settings[K]> };

export type SettingKey = keyof Settings;

export type SettingKind<K extends SettingKey> = SettingsSchema[K]['kind'];

/** `null` はキーの削除を表す。 */
export type SettingsPatch = { [K in SettingKey]?: Settings[K] | null };

export type NumericKey = {
  [K in keyof SettingsSchema]: SettingsSchema[K] extends { kind: 'number' } ? K : never;
}[keyof SettingsSchema];

export type EnumKey = {
  [K in keyof SettingsSchema]: SettingsSchema[K] extends { kind: 'enum' } ? K : never;
}[keyof SettingsSchema];

export type BooleanKey = {
  [K in keyof SettingsSchema]: SettingsSchema[K] extends { kind: 'boolean' } ? K : never;
}[keyof SettingsSchema];

export const DEFAULT_SETTINGS: Settings = Object.fromEntries(
  Object.entries(SETTINGS_SCHEMA).map(([key, entry]) => [
    key,
    Array.isArray(entry.default) ? [...entry.default] : entry.default,
  ]),
) as Settings;

export function isNumericKey(key: SettingKey): key is NumericKey {
  return SETTINGS_SCHEMA[key].kind === 'number';
}

/** `NaN` と `Infinity` は既定値に戻す。 */
export function clampSetting(key: NumericKey, value: number): number {
  const { min, max } = SETTINGS_SCHEMA[key];
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS[key];
  return Math.min(max, Math.max(min, value));
}

export function settingChoices<K extends SettingKey>(key: K): readonly (Settings[K] & string)[] {
  const entry = SETTINGS_SCHEMA[key];
  return (entry.kind === 'enum' ? entry.values : []) as readonly (Settings[K] & string)[];
}

export { SETTINGS_SCHEMA } from './settings-table';
