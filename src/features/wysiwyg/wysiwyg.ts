import type { BlockEditing } from './lazy/block-editing';

/** WYSIWYG モードの間だけ、選んだブロックを編集できるようにする（ADR-0030）。 */
class Wysiwyg {
  #editing: BlockEditing | null = null;
  #current: object = {};

  /**
   * エディターをマウントしてから呼ぶ。
   * @param resume `true` なら、カーソルのあるブロックの編集から始める。
   */
  async start(resume: boolean): Promise<void> {
    const own = {};
    this.#current = own;
    const { blockEditing } = await import('./lazy/block-editing');
    if (this.#current !== own) return;
    this.#editing = blockEditing();
    this.#editing?.start();
    if (resume) await this.#editing?.resume();
  }

  /** 編集の範囲は変えない。 */
  stop(): void {
    this.#current = {};
    this.#editing?.stop();
    this.#editing = null;
  }

  async resume(): Promise<void> {
    await this.#editing?.resume();
  }

  /** 描画した表示に戻す。 */
  async leave(): Promise<void> {
    await this.#editing?.leave();
  }
}

export const wysiwyg = new Wysiwyg();
