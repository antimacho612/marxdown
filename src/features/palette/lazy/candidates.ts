import { splitPath } from '@/lib/path';
import type { RecentEntry } from '@/platform';

export interface FileCandidate {
  path: string;
  name: string;
  detail: string;
}

export function buildCandidates(
  root: string | null,
  files: readonly string[],
  recent: readonly RecentEntry[],
  recentLabel: string,
): FileCandidate[] {
  const seen = new Set<string>();
  const candidates: FileCandidate[] = [];

  for (const entry of recent) {
    if (seen.has(entry.path)) continue;
    seen.add(entry.path);
    candidates.push({ path: entry.path, name: splitPath(entry.path).name, detail: recentLabel });
  }

  for (const path of files) {
    if (seen.has(path)) continue;
    seen.add(path);
    candidates.push({ path, name: splitPath(path).name, detail: relativeDir(root, path) });
  }

  return candidates;
}

function relativeDir(root: string | null, path: string): string {
  const { dir } = splitPath(path);
  if (root === null || !dir.startsWith(root)) return dir;
  return dir.slice(root.length).replace(/^[\\/]+/, '');
}
