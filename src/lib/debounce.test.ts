import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { debounce } from './debounce';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('続けて届いた変更をまとめる', () => {
  it('変更が止まってから 1 回だけ、最後の値で実行する', () => {
    const save = vi.fn();
    const later = debounce(save, 100);

    later('a');
    vi.advanceTimersByTime(99);
    later('b');
    vi.advanceTimersByTime(99);
    expect(save).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(save.mock.calls).toEqual([['b']]);
  });

  it('待っている間に取り消すと、実行しない', () => {
    const save = vi.fn();
    const later = debounce(save, 100);

    later('a');
    later.cancel();
    vi.advanceTimersByTime(200);

    expect(save).not.toHaveBeenCalled();
  });
});
