<script lang="ts">
  interface Props {
    size?: number;
  }

  const { size = 12 }: Props = $props();
</script>

<svg viewBox="0 0 12 12" width={size} height={size} aria-hidden="true" focusable="false">
  <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
</svg>
