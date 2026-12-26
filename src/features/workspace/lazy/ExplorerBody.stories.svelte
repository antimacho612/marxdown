<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import type { DirEntry } from '@/platform';

  import { treeStore } from '../tree.svelte';
  import ExplorerBody from './ExplorerBody.svelte';
  import { filterStore, resetFilter } from './filter.svelte';

  const { Story } = defineMeta({
    title: '画面/エクスプローラーのフィルター',
    component: ExplorerBody,
  });

  const ROOT = 'C:/work/marxdown';

  const ENTRIES: DirEntry[] = [
    { name: 'docs', path: `${ROOT}/docs`, dir: true },
    { name: 'src', path: `${ROOT}/src`, dir: true },
    { name: 'README.md', path: `${ROOT}/README.md`, dir: false },
    { name: 'CHANGELOG.markdown', path: `${ROOT}/CHANGELOG.markdown`, dir: false },
    { name: 'package.json', path: `${ROOT}/package.json`, dir: false },
    { name: 'logo.png', path: `${ROOT}/logo.png`, dir: false },
    { name: 'vite.config.ts', path: `${ROOT}/vite.config.ts`, dir: false },
  ];

  function withFilter(filter: { markdownOnly?: boolean; input?: string; open?: boolean; entries?: DirEntry[] }) {
    return () => {
      treeStore.root = ROOT;
      treeStore.entries = { [ROOT]: filter.entries ?? ENTRIES };
      treeStore.expanded = [];
      treeStore.loading = [];
      treeStore.focusPath = null;

      resetFilter();
      filterStore.markdownOnly = filter.markdownOnly ?? false;
      filterStore.extensionsInput = filter.input ?? '';
      filterStore.extensionsOpen = filter.open ?? false;
    };
  }
</script>

<Story name="既定" loaders={[withFilter({})]} />

<Story name="Markdown だけ" loaders={[withFilter({ markdownOnly: true })]} />

<Story name="拡張子フィルター" loaders={[withFilter({ input: 'json, png', open: true })]} />

<Story name="拡張子フィルターが優先" loaders={[withFilter({ markdownOnly: true, input: 'ts', open: true })]} />

<Story
  name="一致なし"
  loaders={[withFilter({ input: 'rs', open: true, entries: ENTRIES.filter((entry) => !entry.dir) })]}
/>
