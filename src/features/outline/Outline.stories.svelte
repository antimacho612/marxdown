<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { documentStore } from '@/features/document';
  import { settingsStore } from '@/features/settings';
  import type { OutlineItem } from '@/markdown/plugins/line-map';
  import { DEFAULT_SETTINGS, type DocumentMeta } from '@/platform';

  import Outline from './Outline.svelte';

  const { Story } = defineMeta({
    title: 'ペイン/アウトライン',
    component: Outline,
    parameters: { layout: 'fullscreen' },
  });

  const META: DocumentMeta = {
    path: 'C:\\Users\\me\\repos\\marxdown\\docs\\02.architecture/README.md',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 0,
    size: 4096,
    readonly: false,
  };

  function item(level: number, text: string, line: number): OutlineItem {
    return { level, text, line, slug: `h-${line}` };
  }

  const FEW: OutlineItem[] = [item(1, 'メモ', 0), item(2, '今日やること', 4)];

  const TYPICAL: OutlineItem[] = [
    item(1, 'アーキテクチャ', 0),
    item(2, 'レイヤー構成', 8),
    item(2, '起動シーケンス', 20),
    item(3, 'コールド起動', 24),
    item(3, 'ウォーム起動', 60),
    item(2, 'レンダリングパイプライン', 90),
  ];

  const DEEP: OutlineItem[] = [
    item(1, '設計', 0),
    item(2, '前提', 4),
    item(3, '対象環境', 8),
    item(4, 'Windows 11', 12),
    item(5, 'WebView2 Evergreen', 16),
    item(6, '既知の制約（かなり長い見出しで、折り返さずに省略されることを見る）', 20),
    item(2, '結論', 30),
  ];

  const STARTS_AT_H2: OutlineItem[] = [item(2, '概要', 0), item(3, '背景', 6), item(2, '手順', 20)];

  const HUGE: OutlineItem[] = Array.from({ length: 400 }, (_, i) =>
    item((i % 3) + 1, `第 ${i + 1} 節 — 見出しがとても多いドキュメント`, i * 12),
  );

  function seed(outline: OutlineItem[]) {
    return () => {
      documentStore.meta = META;
      documentStore.outline = outline;
      settingsStore.values = { ...settingsStore.values, 'outline.maxDepth': DEFAULT_SETTINGS['outline.maxDepth'] };
    };
  }

  function depth(maxDepth: number) {
    return () => {
      settingsStore.values = { ...settingsStore.values, 'outline.maxDepth': maxDepth };
    };
  }
</script>

{#snippet pane()}
  <div class="sb-pane"><Outline /></div>
{/snippet}

<Story name="通常" loaders={[seed(TYPICAL)]} template={pane} />

<Story name="見出しが無い" loaders={[seed([])]} template={pane} />

<Story name="見出しが 2 個 (自動で折りたたむ)" loaders={[seed(FEW)]} template={pane} />

<Story name="深い階層" loaders={[seed(DEEP)]} template={pane} />

<Story name="深い階層 (h3 までに制限)" loaders={[seed(DEEP), depth(3)]} template={pane} />

<Story name="深さの制限で該当が無い" loaders={[seed(STARTS_AT_H2), depth(1)]} template={pane} />

<Story name="H2 から始まる文書" loaders={[seed(STARTS_AT_H2)]} template={pane} />

<Story name="長大 (400 個)" loaders={[seed(HUGE)]} template={pane} />

<style>
  .sb-pane {
    display: flex;
    flex-direction: column;
    width: 240px;
    height: 100vh;
    border-left: 1px solid var(--mx-color-border-subtle);
    background: var(--mx-color-bg-subtle);
    color: var(--mx-color-fg);
    font-family: var(--mx-font-ui);
    font-size: var(--mx-font-size-ui);
  }
</style>
