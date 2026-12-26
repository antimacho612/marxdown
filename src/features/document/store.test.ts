import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { noticeStore } from '@/lib/notices.svelte';

import { setDirty } from './dirty';
import { documentStore, notifyStatus, STATUS_MESSAGE_MS } from './store.svelte';

function stateKeys(): string[] {
  const proto: object = Object.getPrototypeOf(documentStore);
  const inherited = Object.entries(Object.getOwnPropertyDescriptors(proto))
    .filter(([k, d]) => k !== 'constructor' && typeof d.get === 'function')
    .map(([k]) => k);
  return [...Object.getOwnPropertyNames(documentStore), ...inherited];
}

beforeEach(() => {
  documentStore.meta = null;
  setDirty(false);
  documentStore.outline = [];
  documentStore.frontMatter = null;
  documentStore.stats = null;
  documentStore.textStats = null;
  documentStore.cursor = null;
  documentStore.eolOverride = null;
  noticeStore.current = null;
  documentStore.statusMessage = null;
});

describe('documentStore', () => {
  it('本文を保持するフィールドを持たない', () => {
    // `content` や `html` が現れたら ADR-0005 に違反する。
    const keys = stateKeys();
    expect(keys).not.toContain('content');
    expect(keys).not.toContain('html');
    expect(keys).not.toContain('text');
    expect(keys).not.toContain('doc');
  });

  it('派生値だけを持つ', () => {
    expect(stateKeys().toSorted()).toEqual([
      'cursor',
      'eolOverride',
      'frontMatter',
      'isDirty',
      'meta',
      'outline',
      'session',
      'stats',
      'statusMessage',
      'textStats',
    ]);
  });

  it('メタ情報を更新できる', () => {
    documentStore.meta = {
      path: 'C:/work/a.md',
      eol: 'crlf',
      bom: true,
      encoding: 'utf8',
      mtimeMs: 1,
      size: 10,
      readonly: false,
    };
    expect(documentStore.meta?.eol).toBe('crlf');
  });

  it('通知はひとつだけ保持する（積み上げない）', () => {
    noticeStore.current = { level: 'warning', message: 'a' };
    noticeStore.current = { level: 'error', message: 'b' };
    expect(noticeStore.current).toEqual({ level: 'error', message: 'b' });
  });
});

describe('notifyStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('一時メッセージは既定の時間で消える', () => {
    notifyStatus('外部の変更を読み込みました');
    expect(documentStore.statusMessage).toBe('外部の変更を読み込みました');

    vi.advanceTimersByTime(STATUS_MESSAGE_MS);

    expect(documentStore.statusMessage).toBeNull();
  });

  it('通知バーは出しっぱなしにする（本文の上に重ねるものは操作するまで消さない）', () => {
    noticeStore.current = { level: 'error', message: '読み込めませんでした' };

    vi.advanceTimersByTime(STATUS_MESSAGE_MS * 10);

    expect(noticeStore.current?.message).toBe('読み込めませんでした');
  });

  it('一時メッセージは通知バーを消さない（別の面である）', () => {
    noticeStore.current = { level: 'error', message: '読み込めませんでした' };

    notifyStatus('再読み込みしました');

    expect(noticeStore.current?.message).toBe('読み込めませんでした');
  });

  it('自動消滅の待機中に差し替わったら、後から出たメッセージを消さない', () => {
    notifyStatus('古い');
    vi.advanceTimersByTime(STATUS_MESSAGE_MS - 1);
    notifyStatus('新しい');

    vi.advanceTimersByTime(STATUS_MESSAGE_MS - 1);

    expect(documentStore.statusMessage).toBe('新しい');
  });

  it('タイマーは 1 本しか走らない（ポーリングにしない / N-PERF-05）', () => {
    notifyStatus('a');
    notifyStatus('b');
    notifyStatus('c');
    expect(vi.getTimerCount()).toBe(1);
  });
});
