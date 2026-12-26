import { tauriPlatform } from './tauri';
import type { Platform } from './types';
import { webPlatform } from './web';

export type * from './bindings';
export * from './settings-schema';
export * from './types';

/** NOTE: `@tauri-apps/api` は Tauri の外でも import できるため、注入される内部関数の有無で判定する。 */
function isTauri(): boolean {
  return (
    typeof globalThis !== 'undefined' && ('__TAURI_INTERNALS__' in globalThis || '__MARXDOWN_BOOTSTRAP__' in globalThis)
  );
}

// NOTE: 本番ビルドでは条件が定数になり、`web.ts` がバンドルから外れる（OQ-34）。
let current: Platform = import.meta.env.DEV && !isTauri() ? webPlatform : tauriPlatform;

export function getPlatform(): Platform {
  return current;
}

export function setPlatform(next: Platform): void {
  current = next;
}
