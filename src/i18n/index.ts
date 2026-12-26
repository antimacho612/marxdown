/**
 * NOTE: 文言は読み込みが完了するまで空のため、モジュールの評価時に参照しない。
 * トップレベル await で待つと、rolldown が `main` を細かいチャンクに分けて critical path が増える（ADR-0026）。
 */
import { getLocale, type Locale } from './locale';
import type { Messages } from './types';

export type { LanguageSetting, Locale } from './locale';
export { getLocale, resolveLocale, setLocale } from './locale';
export type { Messages } from './types';

export interface LazyMessages<T> {
  readonly messages: T;
  readonly load: () => Promise<void>;
}

let rewrite: ((messages: object) => void) | undefined;

export function setMessageRewrite(next: (messages: object) => void): void {
  rewrite = next;
}

export function lazyMessages<T extends object>(loaders: Record<Locale, () => Promise<T>>): LazyMessages<T> {
  const messages = {} as T;
  let loading: Promise<void> | undefined;
  async function load(): Promise<void> {
    Object.assign(messages, await loaders[getLocale()]());
    rewrite?.(messages);
  }
  return { messages, load: () => (loading ??= load()) };
}

const core = lazyMessages<Messages>({
  ja: async () => {
    const { ja } = await import('./ja/core');
    return ja;
  },
  en: async () => {
    const { en } = await import('./en/core');
    return en;
  },
});

export const t = core.messages;

export const loadMessages = core.load;
