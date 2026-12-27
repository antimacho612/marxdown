import type { ChangeMarks } from '@/features/preview';
import type { DocumentMeta, Eol } from '@/platform';

import { VisitHistory } from './history';
import { SeenText } from './seen-text';

/** `path` が `null` なのは、一度も保存していない文書だけである。 */
export type StoredMeta = Omit<DocumentMeta, 'path'> & { path: string | null };

/** 1 つのタブが表示する文書の状態。同じタブで別の文書を開くと、中身だけが入れ替わる。 */
export class DocumentSession {
  readonly id: number;

  /** ディスク上の状態を表す。`null` は文書を開いていないことを表す。 */
  meta = $state<StoredMeta | null>(null);
  /** NOTE: `eolOverride` と統合すると、Undo で本文だけ戻したときに改行コードの変更が残っていてもダーティが解除される。 */
  textDirty = $state(false);
  /** `null` は変換の指定が無いことを表す。 */
  eolOverride = $state<Eol | null>(null);
  temporary = $state(false);
  /** 外部の変更で読み直したときに変わった場所。 */
  changes = $state.raw<ChangeMarks | null>(null);

  /** NOTE: リアクティブにしない（ADR-0005）。Monaco のモデルが本文を持つ間と、ディスクから読み直せる間は `null` にする。 */
  text: string | null = null;
  /** 表示中は画面が持つ値が正しいため、`scrollTopOf` で読む。 */
  scrollTop = 0;
  readonly history = new VisitHistory();
  readonly seen = new SeenText();

  /** 本文がどの文書のものかを表す。`meta.path` と違い、名前を付けて保存しても本文を付け替えるまで変わらない。 */
  documentId: string;
  /** タブを閉じてから次の文書へ移るまでの間は、表示中でも本文を読めない。 */
  closed = false;

  constructor(id: number, meta: StoredMeta | null) {
    this.id = id;
    this.meta = meta;
    this.documentId = documentIdOf(meta);
  }

  get isDirty(): boolean {
    return this.textDirty || this.eolOverride !== null;
  }

  /** 保存に使う改行コード。 */
  get eol(): Eol | null {
    return this.eolOverride ?? this.meta?.eol ?? null;
  }

  get nextEol(): Eol | null {
    if (this.eol === null) return null;
    return this.eol === 'lf' ? 'crlf' : 'lf';
  }

  toggleEol(): void {
    const { meta, nextEol } = this;
    if (meta === null || nextEol === null) return;
    this.eolOverride = nextEol === meta.eol ? null : nextEol;
  }
}

export interface UnsavedState {
  textDirty: boolean;
  eolOverride: Eol | null;
}

export function documentIdOf(meta: StoredMeta | null): string {
  if (meta === null) return '<none>';
  return meta.path ?? '<untitled>';
}

/** タブ id は 1 から始まるため衝突しない。 */
export function emptySession(): DocumentSession {
  return new DocumentSession(0, null);
}
