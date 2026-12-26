<script lang="ts">
  import { t } from '@/i18n';
  import { runCommand, type CommandId } from '@/lib/commands';

  import { listedCommands } from './catalog';
  import Palette, { type PaletteItem } from './Palette.svelte';

  interface Props {
    onclose: () => void;
  }

  const { onclose }: Props = $props();

  const items: PaletteItem[] = listedCommands()
    .filter((entry) => entry.id !== 'palette.open')
    .map((entry) => {
      const item: PaletteItem = { id: entry.id, label: entry.label, keywords: entry.keywords };
      return entry.shortcut === undefined ? item : { ...item, shortcut: entry.shortcut };
    });

  function run(id: string): void {
    runCommand(id as CommandId);
  }
</script>

<Palette
  label={t.palette.title}
  placeholder={t.palette.placeholder}
  {items}
  emptyText={t.palette.noMatch}
  noMatchText={t.palette.noMatch}
  onselect={run}
  {onclose}
/>
