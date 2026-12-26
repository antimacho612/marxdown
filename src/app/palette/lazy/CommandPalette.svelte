<script lang="ts">
  import Palette, { type PaletteItem } from '@/features/palette/lazy/Palette.svelte';
  import { t } from '@/i18n';
  import { runCommand, type CommandId } from '@/lib/commands';

  import { listedCommands } from './catalog';

  interface Props {
    onclose: () => void;
  }

  const { onclose }: Props = $props();

  const items: PaletteItem[] = listedCommands().filter((entry) => entry.id !== 'palette.open');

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
