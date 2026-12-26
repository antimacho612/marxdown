import { documentStore } from '@/features/document';
import { t } from '@/i18n';
import { getPlatform } from '@/platform';

import type { ApplyResult } from './inject';

export function reportThemeResult(result: ApplyResult): void {
  const message = result === 'unknown' ? t.themes.unknown : result === 'rejected' ? t.themes.rejected : null;

  if (message === null) {
    if (isOwnNotice(documentStore.notice?.message)) documentStore.notice = null;
    return;
  }
  if (documentStore.notice !== null) return;

  documentStore.notice = {
    level: 'warning',
    message,
    actions: [{ label: t.themes.open, run: () => void getPlatform().settings.openThemesDir() }],
  };
}

function isOwnNotice(message: string | undefined): boolean {
  return message === t.themes.unknown || message === t.themes.rejected;
}
