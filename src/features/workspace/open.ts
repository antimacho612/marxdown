import { t } from '@/i18n';
import { statusMessage } from '@/lib/status-message.svelte';
import type { Encoding } from '@/platform';

import type { DocumentSession } from './document-session.svelte';
import {
  canReread,
  isOpened,
  isReplacing,
  readAndOpen,
  rereadOptions,
  type LoadOptions,
  type OpenResult,
} from './load';
import { confirmDiscard } from './save';
import { shown } from './shown.svelte';

export interface OpenOptions extends LoadOptions {
  confirm?: boolean;
  /** 読み込みを待つ間に、置き換える文書が編集されたときに呼ぶ。省略すると、破棄してよいかを尋ねる。 */
  onEdited?: () => void;
}

export interface ReloadOptions extends Pick<OpenOptions, 'encoding' | 'confirm' | 'onEdited'> {
  encoding?: Encoding;
  status?: string;
}

/** 表示中の文書を置き換える場合は、未保存の内容を破棄してよいかを先に尋ねる。 */
export async function openPath(session: DocumentSession, path: string, options: OpenOptions = {}): Promise<OpenResult> {
  const { confirm = true, onEdited, ...load } = options;
  if (confirm && isReplacing(session) && !(await confirmDiscard())) return null;

  return readAndOpen(session, path, load, () => {
    if (onEdited === undefined) return openPath(session, path, load);
    onEdited();
    return null;
  });
}

export async function reloadCurrent({ status, ...options }: ReloadOptions = {}): Promise<OpenResult> {
  const { session } = shown;
  const path = session.meta?.path ?? null;
  if (path === null) return null;
  if (!canReread(session)) return 'superseded';

  const outcome = await openPath(session, path, { ...rereadOptions(session), ...options });

  if (isOpened(outcome)) statusMessage.show(status ?? t.open.reloaded);
  return outcome;
}
