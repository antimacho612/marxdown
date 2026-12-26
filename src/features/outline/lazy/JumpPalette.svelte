<script lang="ts">
  import Palette, { type PaletteItem } from '@/features/palette/lazy/Palette.svelte';
  import { shown } from '@/features/workspace';
  import { t } from '@/i18n';

  import { jumpToHeading } from '../jump';

  interface Props {
    onclose: () => void;
  }

  const { onclose }: Props = $props();

  const headings = $derived(shown.outline);

  const items = $derived<PaletteItem[]>(
    headings.map((heading) => ({
      id: String(heading.line),
      label: heading.text,
      detail: `H${heading.level}`,
      depth: heading.level - 1,
    })),
  );

  function jump(id: string): void {
    const heading = headings.find((item) => String(item.line) === id);
    if (heading) jumpToHeading(heading);
  }
</script>

<Palette
  label={t.outline.jump}
  placeholder={t.outline.jumpPlaceholder}
  {items}
  emptyText={t.outline.empty}
  noMatchText={t.outline.jumpNoMatch}
  onselect={jump}
  {onclose}
/>
