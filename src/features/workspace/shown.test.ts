import { describe, expect, it } from 'vitest';

import { shown } from './shown.svelte';

/** `$state` は、変換の方式によって自身のプロパティにもアクセサーにもなる。 */
function stateKeys(): string[] {
  const accessors = Object.entries(Object.getOwnPropertyDescriptors(Object.getPrototypeOf(shown) as object))
    .filter(([, descriptor]) => typeof descriptor.get === 'function')
    .map(([key]) => key);
  return [...Object.getOwnPropertyNames(shown), ...accessors].toSorted();
}

describe('表示中の文書', () => {
  it('本文と HTML を保持しない（ADR-0005）', () => {
    expect(stateKeys()).toEqual(['cursor', 'frontMatter', 'outline', 'session', 'stats', 'textStats']);
  });
});
