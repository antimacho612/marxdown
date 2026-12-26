<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { documentStore } from '@/features/document';
  import type { DocumentMeta } from '@/platform';

  import Explorer from './Explorer.svelte';
  import { treeStore } from './tree.svelte';

  const ROOT = 'C:\\Users\\me\\repos\\marxdown';

  const { Story } = defineMeta({
    title: '画面/エクスプローラー',
    component: Explorer,
  });

  const META: DocumentMeta = {
    path: 'C:\\Users\\me\\repos\\marxdown\\README.md',
    eol: 'lf',
    bom: false,
    encoding: 'utf8',
    mtimeMs: 0,
    size: 1024,
    readonly: false,
  };

  function withoutRoot(meta: DocumentMeta | null) {
    return () => {
      treeStore.root = null;
      treeStore.entries = {};
      treeStore.expanded = [];
      treeStore.loading = [];
      treeStore.focusPath = null;
      documentStore.meta = meta;
    };
  }

  function withRoot() {
    return () => {
      treeStore.root = ROOT;
      treeStore.entries = {
        [ROOT]: [
          { name: 'docs', path: `${ROOT}\\docs`, dir: true },
          { name: 'README.md', path: `${ROOT}\\README.md`, dir: false },
          { name: 'package.json', path: `${ROOT}\\package.json`, dir: false },
        ],
      };
      treeStore.expanded = [];
      treeStore.loading = [];
      treeStore.focusPath = null;
      documentStore.meta = META;
    };
  }
</script>

<Story name="フォルダも文書も無い" loaders={[withoutRoot(null)]} />

<Story name="文書だけ開いている" loaders={[withoutRoot(META)]} />

<Story name="フォルダを開いている" loaders={[withRoot()]} />
