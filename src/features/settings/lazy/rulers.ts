/**
 * NOTE: 1 打鍵ごとに反映されるため、`100` を `10` に直した時点で色付きの項目が失われる。
 * 桁ごとに最後の項目を覚えておく。
 */
import type { Ruler } from '@/platform';

export function rulerColumn(ruler: Ruler): number {
  return typeof ruler === 'number' ? ruler : ruler.column;
}

export interface RulerMemory {
  restore(columns: readonly number[], current: readonly Ruler[]): Ruler[];
  forget(): void;
}

export function createRulerMemory(): RulerMemory {
  const known = new Map<number, Ruler>();

  return {
    restore(columns, current) {
      for (const ruler of current) {
        if (typeof ruler === 'number') known.delete(ruler);
        else known.set(ruler.column, ruler);
      }
      return columns.map((column) => known.get(column) ?? column);
    },
    forget() {
      known.clear();
    },
  };
}
