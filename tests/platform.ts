import { afterEach } from 'vitest';

import { getPlatform, setPlatform, type Platform } from '@/platform';

export type PlatformStub = { [K in Exclude<keyof Platform, 'kind'>]?: Partial<Platform[K]> };

const original = getPlatform();

afterEach(() => setPlatform(original));

/** 渡したメソッドだけを差し替える。テストが終わるたびに元へ戻る。 */
export function stubPlatform(stub: PlatformStub): void {
  const current = getPlatform();
  setPlatform({
    kind: current.kind,
    files: { ...current.files, ...stub.files },
    explorer: { ...current.explorer, ...stub.explorer },
    windows: { ...current.windows, ...stub.windows },
    settings: { ...current.settings, ...stub.settings },
    lifecycle: { ...current.lifecycle, ...stub.lifecycle },
    shell: { ...current.shell, ...stub.shell },
  });
}
