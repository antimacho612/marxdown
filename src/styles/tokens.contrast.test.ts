import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { Preset } from '@/features/theme/lazy/preset';
import { PRESETS } from '@/features/theme/lazy/presets';

const SOURCE = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8');

const TEXT_MIN = 4.5;

/** `bg-hover` の上の `fg-subtle` は 4.5 に届かないため、ホバー時は 1 段濃い色を使う。 */
const TEXT_PAIRS: ReadonlyArray<readonly [fg: string, bg: string]> = [
  ['fg', 'bg'],
  ['fg', 'bg-subtle'],
  ['fg', 'bg-inset'],
  ['fg-muted', 'bg'],
  ['fg-muted', 'bg-subtle'],
  ['fg-muted', 'bg-inset'],
  ['fg-subtle', 'bg'],
  ['fg-subtle', 'bg-subtle'],
  ['fg-subtle', 'bg-inset'],
  ['accent', 'bg'],
  ['accent', 'bg-subtle'],
  ['danger', 'bg'],
  ['danger', 'bg-subtle'],
  ['danger', 'bg-inset'],
  ['danger', 'bg-hover'],
  ['warning', 'bg'],
  ['warning', 'bg-subtle'],
  ['warning', 'bg-inset'],
  ['accent-fg', 'accent'],
  ['accent-fg', 'accent-hover'],
  ['accent-fg', 'accent-active'],
];

function block(selector: string): string {
  const start = SOURCE.indexOf(selector);
  expect(start, `${selector} が見つからない`).toBeGreaterThanOrEqual(0);
  const open = SOURCE.indexOf('{', start);
  return SOURCE.slice(open, SOURCE.indexOf('\n}', open));
}

function colors(source: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name, value] of source.matchAll(/--mx-color-([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    if (name && value) found.set(name, value.toLowerCase());
  }
  return found;
}

const PREVIEW = readFileSync(fileURLToPath(new URL('./preview/preview.css', import.meta.url)), 'utf8');

const LIGHT = colors(block(':root {'));
const DARK = colors(block(":root[data-theme='dark']"));
const SYSTEM_DARK = colors(block(':root:not([data-theme='));

function channel(value: number): number {
  const ratio = value / 255;
  return ratio <= 0.040_45 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((index) => channel(Number.parseInt(hex.slice(index, index + 2), 16)));
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

describe.each([
  ['ライト', LIGHT],
  ['ダーク', DARK],
])('%s テーマのコントラスト', (_name, theme) => {
  it.each(TEXT_PAIRS)('%s on %s が 4.5:1 以上', (fg, bg) => {
    const foreground = theme.get(fg);
    const background = theme.get(bg);
    expect(foreground, `--mx-color-${fg} が宣言されていない`).toBeDefined();
    expect(background, `--mx-color-${bg} が宣言されていない`).toBeDefined();

    const ratio = contrast(foreground!, background!);
    expect(ratio, `${foreground} on ${background} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(TEXT_MIN);
  });
});

/** `note` は accent そのものなので、`TEXT_PAIRS` で検査する。 */
function alertHues(): ReadonlyArray<readonly [name: string, hue: number]> {
  const found: Array<readonly [string, number]> = [];
  const pattern = /--mx-color-alert-([\w-]+):\s*oklch\(from var\(--mx-color-accent\) l c (\d+(?:\.\d+)?)\)/g;
  for (const [, name, hue] of PREVIEW.matchAll(pattern)) {
    if (name && hue) found.push([name, Number(hue)]);
  }
  return found;
}

const ALERT_HUES = alertHues();

function toOklch(hex: string): { lightness: number; chroma: number } {
  const [red, green, blue] = [1, 3, 5].map((index) => channel(Number.parseInt(hex.slice(index, index + 2), 16)));
  const long = Math.cbrt(0.412_221_470_8 * red! + 0.536_332_536_3 * green! + 0.051_445_992_9 * blue!);
  const medium = Math.cbrt(0.211_903_498_2 * red! + 0.680_699_545_1 * green! + 0.107_396_956_6 * blue!);
  const short = Math.cbrt(0.088_302_461_9 * red! + 0.281_718_837_6 * green! + 0.629_978_700_5 * blue!);

  const lightness = 0.210_454_255_3 * long + 0.793_617_785 * medium - 0.004_072_046_8 * short;
  const a = 1.977_998_495_1 * long - 2.428_592_205 * medium + 0.450_593_709_9 * short;
  const b = 0.025_904_037_1 * long + 0.782_771_766_2 * medium - 0.808_675_766 * short;
  return { lightness, chroma: Math.hypot(a, b) };
}

function fromOklch(lightness: number, chroma: number, hue: number): string {
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const long = (lightness + 0.396_337_777_4 * a + 0.215_803_757_3 * b) ** 3;
  const medium = (lightness - 0.105_561_345_8 * a - 0.063_854_172_8 * b) ** 3;
  const short = (lightness - 0.089_484_177_5 * a - 1.291_485_548 * b) ** 3;

  const channels = [
    4.076_741_662_1 * long - 3.307_711_591_3 * medium + 0.230_969_929_2 * short,
    -1.268_438_004_6 * long + 2.609_757_401_1 * medium - 0.341_319_396_5 * short,
    -0.004_196_086_3 * long - 0.703_418_614_7 * medium + 1.707_614_701 * short,
  ];

  return `#${channels.map(encode).join('')}`;
}

function encode(value: number): string {
  const encoded = value <= 0.003_130_8 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(encoded * 255)))
    .toString(16)
    .padStart(2, '0');
}

describe.each([
  ['ライト', LIGHT],
  ['ダーク', DARK],
])('%s テーマの GitHub Alerts (ADR-0015)', (_name, theme) => {
  it('preview.css が 4 色の色相を宣言している', () => {
    // 正規表現が一致しなくなり、検査が 0 件のまま通ることを防ぐ。
    expect(ALERT_HUES.map(([name]) => name).toSorted()).toEqual(['caution', 'important', 'tip', 'warning']);
  });

  it.each(ALERT_HUES)('alert-%s on bg が 4.5:1 以上', (name, hue) => {
    const accent = theme.get('accent');
    const background = theme.get('bg');
    expect(accent, '--mx-color-accent が宣言されていない').toBeDefined();
    expect(background, '--mx-color-bg が宣言されていない').toBeDefined();

    const { lightness, chroma } = toOklch(accent!);
    const derived = fromOklch(lightness, chroma, hue);
    const ratio = contrast(derived, background!);
    expect(ratio, `alert-${name} = ${derived} on ${background} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
      TEXT_MIN,
    );
  });
});

const CHIP = /background: color-mix\(in srgb, var\(--mx-color-code-builtin\) (\d+)%, var\(--mx-color-bg\)\);/u.exec(
  PREVIEW,
)?.[1];

function mix(a: string, b: string, ratio: number): string {
  const read = (hex: string): number[] => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
  const right = read(b);
  const channels = read(a).map((value, index) => Math.round(value * ratio + right[index]! * (1 - ratio)));
  return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

describe.each([
  ['ライト', LIGHT],
  ['ダーク', DARK],
])('%s テーマのインラインコード', (_name, theme) => {
  it('code-builtin on インラインコードの背景が 4.5:1 以上', () => {
    expect(CHIP, 'preview.css からインラインコードの背景の比率を読めない').toBeDefined();
    const builtin = theme.get('code-builtin')!;
    const chip = mix(builtin, theme.get('bg')!, Number(CHIP) / 100);
    const ratio = contrast(builtin, chip);
    expect(ratio, `${builtin} on ${chip} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(TEXT_MIN);
  });
});

const CHANGED_TINT = /--mx-changed-tint: light-dark\(rgb\(([\d ]+) \/ (\d+)%\), rgb\(([\d ]+) \/ (\d+)%\)\);/u.exec(
  PREVIEW,
);

function changedTint(background: string, isDark: boolean): string {
  expect(CHANGED_TINT, 'preview.css から印の背景の色を読めない').not.toBeNull();
  const [channels, percent] = CHANGED_TINT!.slice(isDark ? 3 : 1);
  const hex = channels!.split(' ').map((value) => Number(value).toString(16).padStart(2, '0'));
  return mix(`#${hex.join('')}`, background, Number(percent) / 100);
}

/** 元の比が 4.52 で、どの色を重ねても 4.5 を下回る。 */
const NO_CONTRAST_TO_SPARE = new Set(['tokyo-night']);

describe.each([
  ['ライト', LIGHT, false],
  ['ダーク', DARK, true],
] as const)('%s テーマの変更の印', (_name, theme, isDark) => {
  it.each(['fg', 'fg-muted', 'accent'])('%s on 印の背景が 4.5:1 以上', (name) => {
    const tint = changedTint(theme.get('bg')!, isDark);
    const ratio = contrast(theme.get(name)!, tint);
    expect(ratio, `${name} on ${tint} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(TEXT_MIN);
  });
});

describe('配色ごとの変更の印', () => {
  it.each(Object.entries(PRESETS))('%s の本文が印の背景の上で 4.5:1 以上', (id, preset: Preset) => {
    if (NO_CONTRAST_TO_SPARE.has(id)) return;
    for (const isDark of [false, true]) {
      if (preset.scheme === (isDark ? 'light' : 'dark')) continue;
      const { fg, bg } = preset.colors;
      const pick = (color: typeof fg): string => (typeof color === 'string' ? color : color[isDark ? 1 : 0]);
      // 配色が元から 4.5 に届かない場合は、印の影響ではない。
      if (contrast(pick(fg), pick(bg)) < TEXT_MIN) continue;
      expect(contrast(pick(fg), changedTint(pick(bg), isDark))).toBeGreaterThanOrEqual(TEXT_MIN);
    }
  });
});

describe('テーマの宣言', () => {
  it('OS 追従（@media）が data-theme="dark" と同じ値を宣言する', () => {
    expect(Object.fromEntries(SYSTEM_DARK)).toEqual(Object.fromEntries(DARK));
  });

  it('ライトで宣言した色はダークでも宣言されている', () => {
    // Windows の閉じるボタンの色は配色に追従しない。
    const exempt = new Set(['caption-close', 'caption-close-active', 'caption-close-fg']);
    const missing: string[] = [];
    for (const name of LIGHT.keys()) {
      if (!exempt.has(name) && !DARK.has(name)) missing.push(name);
    }
    expect(missing).toEqual([]);
  });
});
