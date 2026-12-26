export function paletteAttr(palette: string): string | undefined {
  return palette === 'default' ? undefined : palette;
}

/** NOTE: 設定ファイルの文字列は検証されていないため、宣言を抜け出せる文字を含む名前は除外する。 */
export function formatFontFamily(input: string): string | null {
  const families = input
    .split(',')
    .map((name) =>
      name
        .trim()
        .replace(/^["'](.*)["']$/u, '$1')
        .trim(),
    )
    .filter((name) => name.length > 0 && !/["'\\;{}()]/u.test(name));

  if (families.length === 0) return null;
  return families.map((name) => JSON.stringify(name)).join(', ');
}
