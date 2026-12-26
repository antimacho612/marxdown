/** NOTE: 本文と HTML はここに置かない（ADR-0005）。 */
import type { OutlineItem } from '@/markdown/plugins/line-map';
import type { TextStats } from '@/markdown/text-stats';
import type { DocumentPayload } from '@/platform';

import { emptySession, type DocumentSession, type StoredMeta } from './document-session.svelte';

export type StoredPayload = Omit<DocumentPayload, 'path'> & { path: string | null };

/** NOTE: `StoredPayload` をそのまま代入しても型は通るが、ストアが本文を保持し続ける（ADR-0005）。 */
export function toMeta(payload: StoredPayload): StoredMeta {
  const { path, eol, bom, encoding, mtimeMs, size, readonly } = payload;
  return { path, eol, bom, encoding, mtimeMs, size, readonly };
}

/** 行も列も 1 始まりで、Monaco の値をそのまま持つ。 */
export interface CursorPosition {
  line: number;
  column: number;
}

export interface RenderStats {
  parseMs: number;
  paintMs: number;
  blocks: number;
}

/** 画面に出ている文書と、その描画結果。 */
class Shown {
  /** 切り替え先を読み込んでいる間は、切り替え元のままである。 */
  session = $state.raw<DocumentSession>(emptySession());

  outline = $state<OutlineItem[]>([]);
  frontMatter = $state<string | null>(null);
  stats = $state<RenderStats | null>(null);
  textStats = $state<TextStats | null>(null);
  cursor = $state<CursorPosition | null>(null);

  clear(): void {
    this.session = emptySession();
    this.outline = [];
    this.frontMatter = null;
    this.stats = null;
    this.textStats = null;
    this.cursor = null;
  }
}

export const shown = new Shown();
