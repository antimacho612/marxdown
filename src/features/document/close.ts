import { paint, releasePreviewResources } from '@/features/preview';
import { getPlatform } from '@/platform';

import { cancelLiveRender } from './live';
import { commitOpen } from './navigation';
import { emptySession } from './session.svelte';
import { documentStore } from './store.svelte';
import { setDocumentText } from './text';

const PREVIEW_SELECTOR = '#mx-preview';

export function closeDocument(): void {
  commitOpen();

  // 予約された再描画が残っていると、消した後に本文が描画される。
  cancelLiveRender();

  const container = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
  if (container) paint(container, []);

  releasePreviewResources();

  const path = documentStore.meta?.path ?? null;

  documentStore.session = emptySession();
  documentStore.outline = [];
  documentStore.frontMatter = null;
  documentStore.stats = null;
  documentStore.textStats = null;
  documentStore.cursor = null;

  // NOTE: エディターを外すと、Monaco とこちら側で本文を二重に持つ。
  setDocumentText('');

  if (path !== null) void getPlatform().unwatchPath(path);
}
