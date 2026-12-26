import { t } from '@/i18n';
import { noticeStore } from '@/lib/notices.svelte';
import { getPlatform } from '@/platform';

import type { ApplyResult } from './inject';

export function reportThemeResult(result: ApplyResult): void {
  const message = result === 'unknown' ? t.themes.unknown : result === 'rejected' ? t.themes.rejected : null;

  if (message === null) {
    if (isOwnNotice(noticeStore.current?.message)) noticeStore.current = null;
    return;
  }
  if (noticeStore.current !== null) return;

  noticeStore.current = {
    level: 'warning',
    message,
    actions: [{ label: t.themes.open, run: () => void getPlatform().settings.openThemesDir() }],
  };
}

function isOwnNotice(message: string | undefined): boolean {
  return message === t.themes.unknown || message === t.themes.rejected;
}
