export interface SrcsetCandidate {
  url: string;
  descriptor: string;
}

export function parseSrcset(value: string): SrcsetCandidate[] {
  const candidates: SrcsetCandidate[] = [];
  const len = value.length;
  let pos = 0;

  while (pos < len) {
    while (pos < len && /[\s,]/.test(value[pos] ?? '')) pos++;
    if (pos >= len) break;

    const urlStart = pos;
    while (pos < len && !/\s/.test(value[pos] ?? '')) pos++;
    let url = value.slice(urlStart, pos);

    let noDescriptor = false;
    while (url.endsWith(',')) {
      url = url.slice(0, -1);
      noDescriptor = true;
    }

    let descriptor = '';
    if (!noDescriptor) {
      while (pos < len && /\s/.test(value[pos] ?? '')) pos++;
      const descStart = pos;
      while (pos < len && value[pos] !== ',') pos++;
      descriptor = value.slice(descStart, pos).trim();
      if (pos < len) pos++;
    }

    if (url !== '') candidates.push({ url, descriptor });
  }

  return candidates;
}

export function formatSrcset(candidates: readonly SrcsetCandidate[]): string {
  return candidates.map((c) => (c.descriptor ? `${c.url} ${c.descriptor}` : c.url)).join(', ');
}
