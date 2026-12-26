import { expect, it } from 'vitest';

import { getPlatform } from './index';

it('Tauri の外では web 実装が選ばれる', () => {
  expect(getPlatform().kind).toBe('web');
});
