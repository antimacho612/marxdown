import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STATUS_MESSAGE_MS, statusMessage } from './status-message.svelte';

describe('statusMessage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    statusMessage.clear();
    vi.useRealTimers();
  });

  it('既定の時間で消える', () => {
    statusMessage.show('外部の変更を読み込みました');
    expect(statusMessage.current).toBe('外部の変更を読み込みました');

    vi.advanceTimersByTime(STATUS_MESSAGE_MS);

    expect(statusMessage.current).toBeNull();
  });

  it('待機中に差し替わったら、後から出た文言を消さない', () => {
    statusMessage.show('古い');
    vi.advanceTimersByTime(STATUS_MESSAGE_MS - 1);
    statusMessage.show('新しい');

    vi.advanceTimersByTime(STATUS_MESSAGE_MS - 1);

    expect(statusMessage.current).toBe('新しい');
  });

  it('タイマーは 1 本しか走らない（ポーリングにしない / N-PERF-05）', () => {
    statusMessage.show('a');
    statusMessage.show('b');
    statusMessage.show('c');
    expect(vi.getTimerCount()).toBe(1);
  });
});
