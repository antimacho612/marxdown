<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import TabStrip from './TabStrip.svelte';
  import { createTab, workspace, type Tab } from './workspace.svelte';

  const { Story } = defineMeta({
    title: '画面/タブ',
    component: TabStrip,
  });

  function tab(id: number, path: string | null, dirty = false): Tab {
    const created = createTab(id, {
      path,
      eol: 'lf',
      bom: false,
      encoding: 'utf8',
      mtimeMs: 0,
      size: 0,
      readonly: false,
    });
    created.textDirty = dirty;
    return created;
  }

  function withTabs(tabs: Tab[], activeId: number) {
    return () => {
      workspace.tabs = tabs;
      workspace.activeId = activeId;
    };
  }

  const DIR = 'C:\\Users\\me\\repos\\marxdown';
</script>

<!-- NOTE: 名前が数字で始まると Storybook の索引が作れない。 -->
<Story name="1 枚" exportName="OneTab" loaders={[withTabs([tab(1, `${DIR}\\README.md`)], 1)]} />

<Story
  name="2 枚"
  exportName="TwoTabs"
  loaders={[withTabs([tab(1, `${DIR}\\README.md`), tab(2, `${DIR}\\docs\\design.md`)], 1)]}
/>

<Story
  name="未保存あり"
  loaders={[withTabs([tab(1, `${DIR}\\README.md`), tab(2, `${DIR}\\notes.md`, true), tab(3, null)], 1)]}
/>

<Story
  name="多い"
  loaders={[
    withTabs(
      Array.from({ length: 12 }, (_, i) => tab(i + 1, `${DIR}\\docs\\0${i}-very-long-document-name.md`)),
      3,
    ),
  ]}
/>
