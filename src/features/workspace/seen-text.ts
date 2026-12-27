export interface SeenStep {
  text: string;
  /** `text` を描画したブロック。省略すると、比べるときにパースし直す。 */
  blocks?: readonly string[] | undefined;
  /** アプリの外で変わったか。 */
  byOthers: boolean;
}

/** 表示した本文の移り変わり。比べ終えた本文 1 つと、まだ比べていない変化を順に持つ。 */
export class SeenText {
  /** 比べ終えた本文。`null` は、まだ何も表示していないことを表す。 */
  text: string | null = null;
  /** `text` を描画したブロック。表示していない間は、メモリを空けるため `null` にする。 */
  blocks: readonly string[] | null = null;

  #steps: SeenStep[] = [];
  #isDraining = false;
  #epoch = {};

  get latest(): string | null {
    return this.#steps.at(-1)?.text ?? this.text;
  }

  record(step: SeenStep): void {
    const last = this.#steps.at(-1);
    if (last === undefined) {
      if (step.text !== this.text || step.blocks !== undefined) this.#steps.push(step);
    } else if (last.text === step.text) last.blocks = step.blocks ?? last.blocks;
    else if (last.byOthers || step.byOthers) this.#steps.push(step);
    else this.#steps[this.#steps.length - 1] = step;
  }

  /** 記録した後に本文が変わっていれば、何もしない。 */
  attach(text: string, blocks: readonly string[]): void {
    const last = this.#steps.at(-1);
    if (last?.text === text) last.blocks = blocks;
    else if (last === undefined && this.text === text) this.#steps.push({ text, blocks, byOthers: false });
  }

  /**
   * 記録した変化を順に比べる。最後の本文を描画するまでは比べない。
   * @param apply `compare` を待つ間に `reset` されると呼ばない。
   */
  async drain<T>(compare: (step: SeenStep) => Promise<T>, apply: (result: T) => void): Promise<void> {
    if (this.#isDraining) return;
    this.#isDraining = true;
    try {
      while (this.#steps.at(-1)?.blocks !== undefined) {
        const step = this.#steps.shift()!;
        const epoch = this.#epoch;
        // eslint-disable-next-line no-await-in-loop -- 印を引き継ぐため、起きた順に比べる
        const result = await compare(step);
        if (epoch !== this.#epoch) continue;
        this.text = step.text;
        this.blocks = step.blocks ?? null;
        apply(result);
      }
    } finally {
      this.#isDraining = false;
    }
  }

  dropBlocks(): void {
    this.blocks = null;
    for (const step of this.#steps) step.blocks = undefined;
  }

  reset(): void {
    this.#epoch = {};
    this.text = null;
    this.blocks = null;
    this.#steps = [];
  }
}
