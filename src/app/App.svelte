<script lang="ts">
  import { Explorer } from '@/features/explorer';
  import { Outline } from '@/features/outline';
  import { LeftPane, RightPane } from '@/features/panes';
  import { isSatellite, SplitDivider, viewStore } from '@/features/view';
  import { shown, TabStrip, workspace } from '@/features/workspace';
  import { noticeStore } from '@/lib/notices.svelte';

  import NoticeBar from './NoticeBar.svelte';
  import StatusBar from './StatusBar.svelte';
  import TitleBar from './TitleBar.svelte';
  import Welcome from './Welcome.svelte';

  const meta = $derived(shown.session.meta);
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
