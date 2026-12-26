import { previewSurface } from '@/features/preview';
import { getPlatform } from '@/platform';

import { liveRender } from './live';
import { navigation } from './navigation';
import { shown } from './shown.svelte';
import { setDocumentText } from './text';

export function closeDocument(): void {
  navigation.commit();

  // 予約された再描画が残っていると、消した後に本文が描画される。
  liveRender.cancel();

  previewSurface.clear();

  const path = shown.session.meta?.path ?? null;

  shown.clear();

  // NOTE: エディターを外すと、Monaco とこちら側で本文を二重に持つ。
  setDocumentText('');

  if (path !== null) void getPlatform().files.unwatchPath(path);
}
