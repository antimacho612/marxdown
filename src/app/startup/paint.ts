import { externalOpenActions, type StoredPayload } from '@/features/document';
import { decideInitialMode, initMode } from '@/features/mode';
import { reportSettingsProblem } from '@/features/settings';
import { awaitPreviewTheme, enableThemeNotices } from '@/features/theme';
import { setTreeRoot, takeTabTransfer, workspace } from '@/features/workspace';
import { t } from '@/i18n';
import { describeOpenError } from '@/i18n/describe-error';
import { noticeStore } from '@/lib/notices.svelte';
import type { Bootstrap, DocumentPayload, Platform } from '@/platform';

/** 最初の文書を描く。IPC は、本文を得るために必要なものと、描画を待たせないものだけを呼ぶ。 */
export async function paint(
  { files }: Pick<Platform, 'files'>,
  bootstrap: Bootstrap | null,
  renderShell: () => void,
): Promise<void> {
  if (bootstrap?.workspaceRoot) void setTreeRoot(bootstrap.workspaceRoot);

  const transferId = bootstrap?.transfer ?? null;
  const transferred = transferId === null ? null : await takeTabTransfer(transferId);
  const initial: StoredPayload | null = transferred
    ? { ...transferred.meta, content: transferred.text }
    : await readInitialDocument(files, bootstrap);

  await awaitPreviewTheme();

  initMode(decideInitialMode(bootstrap, initial));

  if (initial) {
    await workspace.openPayload(initial, {
      trace: true,
      betweenParseAndPaint: renderShell,
      ...(transferred && {
        scrollTop: transferred.scrollTop,
        remember: false,
        unsaved: { textDirty: transferred.dirty, eolOverride: transferred.eolOverride },
      }),
    });
  } else {
    renderShell();
  }

  // NOTE: 文書を開く処理は描画に成功すると通知を閉じるため、その後に出す。
  reportStartupProblems(bootstrap);
  enableThemeNotices();
}

async function readInitialDocument(
  files: Platform['files'],
  bootstrap: Bootstrap | null,
): Promise<DocumentPayload | null> {
  const doc = bootstrap?.document ?? null;
  if (doc === null) return null;
  if (doc.content !== null) return { ...doc, content: doc.content };

  try {
    return await files.readDocument(doc.path);
  } catch (e) {
    noticeStore.current = { level: 'error', message: describeOpenError(e, doc.path) };
    return null;
  }
}

function reportStartupProblems(bootstrap: Bootstrap | null): void {
  // NOTE: 通知は後から出したものが前のものを上書きするため、重要度の低い順に出す。
  reportSettingsProblem(bootstrap?.settingsError ?? null);

  if (bootstrap?.documentError) {
    const e = bootstrap.documentError;
    noticeStore.current = {
      level: 'error',
      message: describeOpenError(e, e.path),
      ...(e.kind === 'binary' && { actions: externalOpenActions(e.path) }),
    };
  }
  if (bootstrap && bootstrap.unknownArgs.length > 0) {
    noticeStore.current = {
      level: 'warning',
      message: t.error.unknownArgs(bootstrap.unknownArgs),
    };
  }
}
