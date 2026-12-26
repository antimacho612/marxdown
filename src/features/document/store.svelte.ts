/** NOTE: 本文と HTML はここに置かない（ADR-0005）。 */
import type { OutlineItem } from '@/markdown/plugins/line-map';
import type { TextStats } from '@/markdown/text-stats';
import type { DocumentMeta, DocumentPayload, Eol } from '@/platform';

/** `path` が `null` なのは、一度も保存していない文書だけである。 */
export type StoredMeta = Omit<DocumentMeta, 'path'> & { path: string | null };

export type StoredPayload = Omit<DocumentPayload, 'path'> & { path: string | null };

/** NOTE: `StoredPayload` をそのまま代入しても型は通るが、ストアが本文を保持し続ける（ADR-0005）。 */
export function toMeta(payload: StoredPayload): StoredMeta {
  const { path, eol, bom, encoding, mtimeMs, size, readonly } = payload;
  return { path, eol, bom, encoding, mtimeMs, size, readonly };
}

export interface NoticeAction {
  label: string;
  run: () => void;
}

export interface Notice {
  level: 'info' | 'warning' | 'error';
  message: string;
  actions?: NoticeAction[];
}

export const STATUS_MESSAGE_MS = 3000;

/** 行も列も 1 始まりで、Monaco の値をそのまま持つ。 */
export interface CursorPosition {
  line: number;
  column: number;
}

export interface RenderStats {
  parseMs: number;
  paintMs: number;
  chunks: number;
}

class DocumentStore {
  meta = $state<StoredMeta | null>(null);
  isDirty = $state(false);
  outline = $state<OutlineItem[]>([]);
  frontMatter = $state<string | null>(null);
  stats = $state<RenderStats | null>(null);
  textStats = $state<TextStats | null>(null);
  cursor = $state<CursorPosition | null>(null);
  /**
   * `null` は変換の指定が無いことを表す。
   * ディスク上の状態を表す `meta` とは分けて持つ。
   */
  eolOverride = $state<Eol | null>(null);

  notice = $state<Notice | null>(null);

  #statusMessage = $state<string | null>(null);

  #dismissTimer: ReturnType<typeof setTimeout> | null = null;

  get statusMessage(): string | null {
    return this.#statusMessage;
  }

  set statusMessage(message: string | null) {
    this.#statusMessage = message;
    this.#scheduleDismiss(message);
  }

  #scheduleDismiss(message: string | null): void {
    if (this.#dismissTimer !== null) {
      clearTimeout(this.#dismissTimer);
      this.#dismissTimer = null;
    }
    if (message === null) return;

    this.#dismissTimer = setTimeout(() => {
      this.#dismissTimer = null;
      if (this.#statusMessage === message) this.#statusMessage = null;
    }, STATUS_MESSAGE_MS);
  }
}

export const documentStore = new DocumentStore();

export function notifyStatus(message: string): void {
  documentStore.statusMessage = message;
}
