/** 初めて呼んだときだけ実行し、以後は同じ結果を返す。 */
export function once<T>(run: () => T): () => T {
  let done: { value: T } | null = null;
  return () => {
    done ??= { value: run() };
    return done.value;
  };
}
