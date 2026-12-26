<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import type { DirEntry } from '@/platform';

  import { treeStore } from '../tree.svelte';
  import FileTree from './FileTree.svelte';
  import { filterStore } from './filter.svelte';
  import { selection, type Editing } from './selection.svelte';

  const { Story } = defineMeta({
    title: '画面/ファイルツリー',
    component: FileTree,
  });

  function file(dir: string, name: string): DirEntry {
    return { name, path: `${dir}/${name}`, dir: false };
  }

  function folder(dir: string, name: string): DirEntry {
    return { name, path: `${dir}/${name}`, dir: true };
  }

  const ROOT = 'C:/work/marxdown';

  function withTree(entries: Record<string, DirEntry[]>, expanded: string[] = []) {
    return () => {
      treeStore.root = ROOT;
      treeStore.entries = entries;
      treeStore.expanded = expanded;
      treeStore.loading = [];
      treeStore.focusPath = null;
      Object.assign(filterStore, { markdownOnly: false, extensionsInput: '', extensionsOpen: false });
      Object.assign(selection, {
        selected: [],
        anchor: null,
        clipboard: null,
        editing: null,
        dropTarget: null,
        refocus: null,
        menu: null,
      });
    };
  }

  function withOperation(state: { selected?: string[]; cut?: string[]; drop?: string; editing?: Editing }) {
    return () => {
      withTree(NESTED, [`${ROOT}/docs`])();
      selection.selected = state.selected ?? [];
      selection.clipboard = state.cut ? { paths: state.cut, mode: 'cut' } : null;
      selection.dropTarget = state.drop ?? null;
      selection.editing = state.editing ?? null;
    };
  }

  const FLAT = {
    [ROOT]: [
      folder(ROOT, 'docs'),
      folder(ROOT, 'src'),
      file(ROOT, 'README.md'),
      file(ROOT, 'package.json'),
      file(ROOT, 'vite.config.ts'),
    ],
  };

  const NESTED = {
    ...FLAT,
    [`${ROOT}/docs`]: [
      folder(`${ROOT}/docs`, '02.architecture'),
      file(`${ROOT}/docs`, 'README.md'),
      file(`${ROOT}/docs`, '00.design-brief.md'),
    ],
  };
</script>

<Story name="1 階層" exportName="OneLevel" loaders={[withTree(FLAT)]} />

<Story name="展開" loaders={[withTree(NESTED, [`${ROOT}/docs`])]} />

<Story name="空" loaders={[withTree({ [ROOT]: [] })]} />

<Story
  name="選択と切り取り"
  loaders={[
    withOperation({
      selected: [`${ROOT}/README.md`, `${ROOT}/package.json`],
      cut: [`${ROOT}/docs/00.design-brief.md`],
      drop: `${ROOT}/src`,
    }),
  ]}
/>

<Story name="リネーム中" loaders={[withOperation({ editing: { kind: 'rename', path: `${ROOT}/docs/README.md` } })]} />

<Story
  name="新規作成中"
  loaders={[withOperation({ editing: { kind: 'create', parent: `${ROOT}/docs`, dir: false } })]}
/>
