import { beforeEach, describe, expect, it } from 'vitest';

import { VisitHistory } from './history';

let history: VisitHistory;

beforeEach(() => {
  history = new VisitHistory();
});

describe('リンク遷移の履歴 (F-NAV-07)', () => {
  it('何も開いていなければどちらへも動けない', () => {
    expect(history.canGoBack).toBe(false);
    expect(history.canGoForward).toBe(false);
    expect(history.step(-1, 0)).toBeNull();
  });

  it('1 枚目を開いただけでは戻れない', () => {
    history.push('a.md', 0);

    expect(history.canGoBack).toBe(false);
    expect(history.canGoForward).toBe(false);
  });

  it('辿った順に戻り、進める', () => {
    history.push('a.md', 0);
    history.push('b.md', 0);
    history.push('c.md', 0);

    expect(history.step(-1, 0)?.path).toBe('b.md');
    expect(history.step(-1, 0)?.path).toBe('a.md');
    expect(history.canGoBack).toBe(false);
    expect(history.step(1, 0)?.path).toBe('b.md');
  });

  it('離れる直前のスクロール位置を憶えていて、戻ると返す', () => {
    history.push('a.md', 0);
    history.push('b.md', 1200);

    expect(history.step(-1, 300)?.scrollTop).toBe(1200);
    expect(history.step(1, 0)?.scrollTop).toBe(300);
  });

  it('戻ってから別の場所へ行くと、進む側は捨てられる', () => {
    history.push('a.md', 0);
    history.push('b.md', 0);
    history.step(-1, 0);

    history.push('c.md', 0);

    expect(history.canGoForward).toBe(false);
    expect(history.step(-1, 0)?.path).toBe('a.md');
    expect(history.canGoBack).toBe(false);
  });

  it('同じファイルを開き直しても積まない', () => {
    history.push('a.md', 0);
    history.push('a.md', 500);

    expect(history.canGoBack).toBe(false);
  });

  it('開けなかったときは現在位置を戻す（押した回数と段数を合わせる）', () => {
    history.push('a.md', 0);
    history.push('b.md', 0);

    history.step(-1, 0);
    history.revert(-1);

    expect(history.canGoForward).toBe(false);
    expect(history.step(-1, 0)?.path).toBe('a.md');
  });

  it('上限を超えたぶんは古いほうから捨てる', () => {
    for (let i = 0; i < 80; i++) history.push(`${i}.md`, 0);

    const visited: (string | undefined)[] = [];
    while (history.canGoBack) visited.push(history.step(-1, 0)?.path);

    expect(visited).toHaveLength(49);
    expect(visited.at(-1)).toBe('30.md');
  });

  it('移動したファイルのパスを付け替える', () => {
    history.push('a.md', 0);
    history.push('b.md', 0);

    history.relocate((path) => (path === 'a.md' ? 'moved.md' : null));

    expect(history.step(-1, 0)?.path).toBe('moved.md');
  });
});
