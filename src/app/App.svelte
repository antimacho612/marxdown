<script lang="ts">
  import { documentStore } from '@/features/document';
  import { Outline } from '@/features/outline';
  import { LeftPane, RightPane } from '@/features/panes';
  import { isSatellite, SplitDivider, viewStore } from '@/features/view';
  import { Explorer, TabStrip, Welcome, workspace } from '@/features/workspace';
  import { noticeStore } from '@/lib/notices.svelte';

  import NoticeBar from './NoticeBar.svelte';
  import StatusBar from './StatusBar.svelte';
  import TitleBar from './TitleBar.svelte';

  const meta = $derived(documentStore.meta);
</script>

{#snippet tabs()}
  <TabStrip />
{/snippet}

<TitleBar center={workspace.tabs.length > 0 ? tabs : undefined} />

{#if noticeStore.current}
  <NoticeBar notice={noticeStore.current} />
{/if}

{#if !meta && !isSatellite()}
  <Welcome />
{/if}

{#if viewStore.mode === 'split'}
  <SplitDivider />
{/if}

{#if viewStore.panes.left.open && !isSatellite()}
  <LeftPane>
    <Explorer />
  </LeftPane>
{/if}

{#if viewStore.panes.right.open && !isSatellite()}
  <RightPane>
    <Outline />
  </RightPane>
{/if}

<StatusBar />
