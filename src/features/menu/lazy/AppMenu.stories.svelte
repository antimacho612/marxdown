<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { documentStore } from '@/features/document';
  import { recentStore } from '@/features/workspace';
  import type { DocumentMeta } from '@/platform';

  import AppMenu from './AppMenu.svelte';

  const { Story } = defineMeta({
    title: 'シェル/ハンバーガーメニュー',
    component: AppMenu,
    parameters: { layout: 'fullscreen' },
    args: { onclose: () => {}, focusLast: false },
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

  const SAMPLE = [
    'C:\\Users\\me\\repos\\marxdown\\README.md',
    'C:\\Users\\me\\repos\\marxdown\\docs.local\\00.design-brief.md',
    'C:\\Users\\me\\repos\\marxdown\\docs.local\\02.architecture/README.md',
  ];

  function seed(meta: DocumentMeta | null, paths: string[]) {
    return () => {
      documentStore.meta = meta;
      recentStore.entries = paths.map((path, i) => ({ path, openedAtMs: i }));
    };
  }
</script>

{#snippet anchored(args: { onclose: () => void; focusLast: boolean })}
  <div class="sb-anchor">
    <AppMenu {...args} />
  </div>
{/snippet}

<Story name="ファイルを開いている" loaders={[seed(BASE, SAMPLE)]} template={anchored} />

<Story name="ファイル未オープン" loaders={[seed(null, SAMPLE)]} template={anchored} />

<Story name="履歴なし" loaders={[seed(BASE, [])]} template={anchored} />

<Story
  name="長いパスの履歴"
  loaders={[
    seed(BASE, [
      'C:\\Users\\me\\Documents\\projects\\2026\\q3\\customer-a\\deliverables\\spec\\requirements.md',
      ...SAMPLE,
    ]),
  ]}
  template={anchored}
/>

<style>
  .sb-anchor {
    position: relative;
    height: 20rem;
    background: var(--mx-color-bg);
  }
</style>
