/**
 * NOTE: provider を登録すると、Monaco は字下げと region の印による折りたたみを行わなくなる。
 * 範囲は行を走査せず、アウトラインと同じ見出しから作る。
 */
import { liveRender } from '@/features/workspace';

import { headingRanges } from './heading-ranges';
import { MARKDOWN_LANGUAGE_ID, monaco } from './monaco';
import { watchOutline } from './watch-outline.svelte';

/** NOTE: 折りたたみの状態は `restoreViewState` が本文と照合して戻す。 */
export function installHeadingFolding(editor: monaco.editor.IStandaloneCodeEditor): void {
  const changed = new monaco.Emitter<monaco.languages.FoldingRangeProvider>();

  const provider: monaco.languages.FoldingRangeProvider = {
    onDidChange: changed.event,
    async provideFoldingRanges(model, _context, token) {
      if (model !== editor.getModel()) return [];
      const outline = await liveRender.latestOutline();
      if (token.isCancellationRequested || model.isDisposed()) return [];
      return headingRanges(outline, model.getLineCount(), (line) => model.getLineFirstNonWhitespaceColumn(line) === 0);
    },
  };

  monaco.languages.registerFoldingRangeProvider(MARKDOWN_LANGUAGE_ID, provider);
  watchOutline(() => {
    changed.fire(provider);
  });
}
