<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { documentStore } from '@/features/document';
  import { viewStore } from '@/features/view';
  import type { DocumentMeta } from '@/platform';

  import TitleBar from './TitleBar.svelte';

  const { Story } = defineMeta({
    title: 'シェル/タイトルバー',
    component: TitleBar,
    parameters: { layout: 'fullscreen' },
  });

  const BASE: DocumentMeta = {
    path: 'C:\\Users\\me\\repos\\marxdown\\README.md',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 0,
    size: 12_288,
    readonly: false,
  };

  function seed(meta: DocumentMeta | null, maximized = false) {
    return () => {
      documentStore.meta = meta;
      viewStore.maximized = maximized;
    };
  }
</script>

<Story name="ファイル未オープン" loaders={[seed(null)]} />

<Story name="最大化中" loaders={[seed(null, true)]} />

<Story name="タブを差し込んだところ" loaders={[seed(BASE)]} asChild>
  <TitleBar center={fakeTabs} />
</Story>

{#snippet fakeTabs()}
  <div class="sb-tabs">
    <span class="sb-tab sb-tab--active">README.md</span>
    <span class="sb-tab">design.md</span>
    <span class="sb-tab">notes.md ●</span>
  </div>
{/snippet}

<style>
  .sb-tabs {
    display: flex;
    align-items: stretch;
    min-width: 0;
    height: 100%;
  }

  .sb-tab {
    display: flex;
    align-items: center;
    padding-inline: var(--mx-space-3);
    border-inline-end: 1px solid var(--mx-color-border-subtle);
    color: var(--mx-color-fg-subtle);
    white-space: nowrap;
  }

  .sb-tab--active {
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
  }
</style>
