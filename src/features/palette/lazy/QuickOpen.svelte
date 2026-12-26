<script lang="ts">
  import { documentStore, recentStore } from '@/features/document';
  import { workspace, workspaceRoot } from '@/features/workspace';
  import { t } from '@/i18n';
  import { getPlatform } from '@/platform';

  import { buildCandidates, type FileCandidate } from './candidates';
  import Palette, { type PaletteItem } from './Palette.svelte';

  interface Props {
    onclose: () => void;
  }

  const { onclose }: Props = $props();

  const root = workspaceRoot(documentStore.meta?.path ?? null);

  let candidates = $state<FileCandidate[]>(buildCandidates(root, [], recentStore.entries, t.quickOpen.recent));
  let note = $state('');

  $effect(() => {
    if (root === null) return;

    let alive = true;
    void (async () => {
      try {
        const list = await getPlatform().explorer.listFiles(root);
        if (!alive) return;
        candidates = buildCandidates(root, list.files, recentStore.entries, t.quickOpen.recent);
        if (list.truncated) note = t.quickOpen.truncated(list.files.length);
      } catch {
        // 失敗しても、最近開いたファイルから選べる。
      }
    })();

    return () => {
      alive = false;
    };
  });

  const items: PaletteItem[] = $derived(
    candidates.map((candidate) => ({ id: candidate.path, label: candidate.name, detail: candidate.detail })),
  );

  function open(path: string): void {
    void workspace.openPath(path);
  }
</script>

<Palette
  label={t.quickOpen.title}
  placeholder={t.quickOpen.placeholder}
  {items}
  {note}
  emptyText={t.quickOpen.empty}
  noMatchText={t.quickOpen.noMatch}
  onselect={open}
  {onclose}
/>
