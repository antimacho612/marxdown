import { previewSurface, type ChangeMarks } from '@/features/preview';
import type * as Lazy from '@/features/preview/lazy/changes';
import { settingsStore } from '@/features/settings';
import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import { previewElement } from '@/lib/preview-element';
import { statusMessage } from '@/lib/status-message.svelte';
import type { ParseResult } from '@/markdown/protocol';

import type { DocumentSession } from './document-session.svelte';
import { getParseOptions, getParser } from './parser';
import type { SeenStep } from './seen-text';
import { shown } from './shown.svelte';

type Marks = ChangeMarks | null;

/**
 * 外部の変更で読み直したときに、変わったブロックへ印を付ける。
 * 自分の編集と外部の変更を区別するため、本文が変わるたびに `SeenText` へ記録し、描画が終わるたびに順に比べる。
 */
class ChangeTracker {
  #lazy: typeof Lazy | null = null;
  #isPainted = false;
  #visit: Lazy.Visit | null = null;

  constructor() {
    previewSurface.onRendered(() => void this.#catchUp(shown.session));
  }

  clear(): void {
    shown.session.changes = null;
    this.#paint();
  }

  jump(delta: 1 | -1): void {
    const container = previewElement();
    const { changes } = shown.session;
    if (container === null || changes === null || this.#lazy === null || viewStore.mode === 'edit') return;
    this.#visit = this.#lazy.visitMark(container, delta, this.#visit);
    if (this.#visit !== null) statusMessage.show(t.changes.position(this.#visit.index + 1, changes.count));
  }

  async #catchUp(session: DocumentSession): Promise<void> {
    const { seen } = session;
    await seen.drain(
      (step) => this.#compare(session, step),
      (marks) => (session.changes = marks),
    );
    if (shown.session === session) this.#paint();
    else seen.dropBlocks();
  }

  /** 比べられなくても本文は表示できているため、失敗したら印を付けない。 */
  async #compare(session: DocumentSession, step: SeenStep): Promise<Marks> {
    try {
      return await this.#advance(session, step);
    } catch {
      return null;
    }
  }

  async #advance(session: DocumentSession, { text, blocks, byOthers }: SeenStep): Promise<Marks> {
    const { seen } = session;
    if (!settingsStore.values['preview.highlightChanges'] || seen.text === null) return null;
    const isSameText = text === seen.text;
    if (isSameText && seen.blocks === null) return session.changes;
    if (!byOthers && session.changes === null) return null;

    this.#lazy ??= await import('@/features/preview/lazy/changes');
    const before = seen.blocks ?? (await parseBlocks(seen.text));
    const after = blocks ?? (await parseBlocks(text));
    // Marp のスライドと空の文書には、印を付けるブロックが無い。
    if (after.length === 0) return null;
    // NOTE: 待つ間に印が消されることがあるため、`changes` は待った後に読む。
    return this.#lazy.advanceMarks(session.changes, before, after, byOthers && !isSameText);
  }

  #paint(): void {
    const container = previewElement();
    const { changes, seen } = shown.session;
    if (container === null || this.#lazy === null) return;
    if (changes !== null && seen.blocks !== null) {
      this.#lazy.paintMarks(container, seen.blocks, changes);
      this.#isPainted = true;
    } else if (this.#isPainted) {
      this.#lazy.clearMarks(container);
      this.#isPainted = false;
    }
  }
}

export const changeTracker = new ChangeTracker();

async function parseBlocks(text: string): Promise<ParseResult['blocks']> {
  const { blocks } = await getParser().parse(text, getParseOptions());
  return blocks;
}
