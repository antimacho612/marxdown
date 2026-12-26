import type { StoredPayload } from './store.svelte';

/**
 * `mtimeMs` は参照されない。
 * 保存時は `expectedMtimeMs: null`（新規作成）で書き込む。
 */
export function untitledPayload(): StoredPayload {
  return {
    path: null,
    content: '',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 0,
    size: 0,
    readonly: false,
  };
}
