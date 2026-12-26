import { documentStore } from '@/features/document';
import { t } from '@/i18n';
import { describeOpenError } from '@/i18n/describe-error';
import { noticeStore } from '@/lib/notices.svelte';
import { dirOf, splitPath } from '@/lib/path';
import { previewElement } from '@/lib/preview-element';
import { getPlatform } from '@/platform';

import type { ExportFormat } from '..';
import { buildHtml } from './html';
import { printToPdf } from './print';
import { render } from './render';

export async function exportDocument(format: ExportFormat): Promise<void> {
  const meta = documentStore.meta;
  const surface = previewElement();
  if (!meta || !surface) return;

  try {
    const body = await render({ light: format === 'pdf', baseDir: dirOf(meta.path ?? '') });
    const saved =
      format === 'html'
        ? await getPlatform().files.exportHtml(await buildHtml({ body, surface, title: titleOf(meta.path) }), meta.path)
        : await printToPdf(body, surface, meta.path);
    if (saved === null) return;

    noticeStore.current = {
      level: 'info',
      message: t.export.done(saved),
      actions: [{ label: t.export.reveal, run: () => void getPlatform().shell.revealInFileManager(saved) }],
    };
  } catch (e) {
    noticeStore.current = { level: 'error', message: t.export.failed(describeOpenError(e, '')) };
  }
}

function titleOf(path: string | null): string {
  return path === null ? t.titlebar.untitled : splitPath(path).name;
}
