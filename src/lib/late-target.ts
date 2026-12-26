/** 遅延読み込みなどでまだ表示されていない部品への依頼を、表示されるまで預かる。預かるのは最後の 1 件だけである。 */
export class LateTarget<Args extends unknown[] = []> {
  #run: ((...args: Args) => void) | null = null;
  #waiting: Args | null = null;

  /** 返す関数は登録を取り消す。 */
  attach(run: (...args: Args) => void): () => void {
    this.#run = run;
    const waiting = this.#waiting;
    this.#waiting = null;
    if (waiting !== null) run(...waiting);

    return () => {
      if (this.#run === run) this.#run = null;
    };
  }

  request(...args: Args): void {
    if (this.#run === null) this.#waiting = args;
    else this.#run(...args);
  }
}
