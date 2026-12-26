/** NOTE: sticky はスクロール容器を基準にするため、横スクロールする表では見出しを固定できない。 */

const TOLERANCE = 1;

function overflows(table: HTMLElement): boolean {
  return table.scrollWidth - table.clientWidth > TOLERANCE;
}

/** NOTE: 測るたびにレイアウトが再計算されないよう、読み取りと書き込みをまとめる。 */
export function measureTables(container: HTMLElement): void {
  const tables = [...container.querySelectorAll<HTMLElement>('.mx-table')];
  if (tables.length === 0) return;

  for (const table of tables) {
    delete table.dataset['mxWide'];
    delete table.dataset['mxFits'];
    delete table.dataset['mxScrolls'];
  }

  const wide = tables.map((table) => overflows(table));

  for (const [index, table] of tables.entries()) {
    if (wide[index]) table.dataset['mxWide'] = '';
  }

  const scrolls = tables.map((table, index) => wide[index] && overflows(table));

  for (const [index, table] of tables.entries()) {
    if (scrolls[index]) table.dataset['mxScrolls'] = '';
    else table.dataset['mxFits'] = '';
  }
}

/** 本文の幅が変わるたびに、表を測り直す。 */
export class TableObserver {
  #observed: { container: HTMLElement; observer: ResizeObserver } | null = null;

  observe(container: HTMLElement): void {
    measureTables(container);
    if (this.#observed?.container === container) return;
    this.release();

    // NOTE: 高さは属性の付け外しでも変わり、循環的な再計算になるため幅だけを見る。
    let lastWidth = container.clientWidth;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (Math.abs(width - lastWidth) < TOLERANCE) return;
      lastWidth = width;
      measureTables(container);
    });
    observer.observe(container);
    this.#observed = { container, observer };
  }

  /** 常駐するため、閉じた文書の監視を残さない。 */
  release(): void {
    this.#observed?.observer.disconnect();
    this.#observed = null;
  }
}
