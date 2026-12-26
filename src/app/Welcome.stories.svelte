<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { recentStore } from '@/features/workspace';

  import Welcome from './Welcome.svelte';

  const { Story } = defineMeta({
    title: '画面/Welcome',
    component: Welcome,
    parameters: { layout: 'fullscreen' },
  });

  function withRecent(paths: string[]) {
    return () => {
      recentStore.entries = paths.map((path, i) => ({ path, openedAtMs: i }));
    };
  }

  const SAMPLE = [
    'C:\\Users\\me\\repos\\marxdown\\README.md',
    'C:\\Users\\me\\repos\\marxdown\\docs.local\\00.design-brief.md',
    'C:\\Users\\me\\repos\\marxdown\\docs.local\\02.architecture/README.md',
  ];
</script>

<Story name="履歴あり" loaders={[withRecent(SAMPLE)]} />

<Story name="履歴なし" loaders={[withRecent([])]} />

<Story
  name="履歴が上限を超えている"
  loaders={[withRecent(Array.from({ length: 12 }, (_, i) => `C:\\Users\\me\\notes\\note-${String(i + 1)}.md`))]}
/>

<Story
  name="長いパス"
  loaders={[
    withRecent(['C:\\Users\\me\\Documents\\projects\\2026\\q3\\customer-a\\deliverables\\spec\\requirements.md']),
  ]}
/>
