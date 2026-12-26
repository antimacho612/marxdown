<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { viewStore } from '@/features/view';
  import { shown, type StoredMeta } from '@/features/workspace';
  import { statusMessage } from '@/lib/status-message.svelte';
  import type { ViewMode } from '@/platform';

  import StatusBar from './StatusBar.svelte';

  const { Story } = defineMeta({
    title: 'シェル/ステータスバー',
    component: StatusBar,
    parameters: { layout: 'fullscreen' },
  });

  const BASE: StoredMeta = {
    path: 'C:\\Users\\me\\repos\\marxdown\\README.md',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 0,
    size: 12_288,
    readonly: false,
  };

  function seed(meta: StoredMeta | null, zoom = 1, mode: ViewMode = 'preview', message: string | null = null) {
    return () => {
      shown.session.meta = meta;
      if (message === null) statusMessage.clear();
      else statusMessage.show(message);
      shown.textStats = meta ? { chars: 12_345, words: 2100, readingMinutes: 4 } : null;
      viewStore.zoom = zoom;
      viewStore.mode = mode;
      shown.cursor = mode === 'preview' ? null : { line: 42, column: 8 };
    };
  }
</script>

<Story name="通常" loaders={[seed(BASE)]} />

<Story name="CRLF + BOM" loaders={[seed({ ...BASE, eol: 'crlf', bom: true })]} />

<Story name="読み取り専用" loaders={[seed({ ...BASE, readonly: true })]} />

<Story name="Edit (カーソル位置)" loaders={[seed(BASE, 1, 'edit')]} />

<Story name="拡大中" loaders={[seed(BASE, 1.5)]} />

<Story name="ファイル未オープン" loaders={[seed(null)]} />

<Story name="一時メッセージ" loaders={[seed(BASE, 1, 'preview', '外部の変更を読み込みました')]} />

<Story
  name="深いパス"
  loaders={[
    seed({
      ...BASE,
      path: 'C:\\Users\\me\\Documents\\projects\\2026\\q3\\customer-a\\deliverables\\spec\\requirements-and-acceptance-criteria.md',
    }),
  ]}
/>

<Story name="無題" loaders={[seed({ ...BASE, path: null })]} />
