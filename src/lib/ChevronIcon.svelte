<script lang="ts">
  interface Props {
    expanded: boolean;
    size?: number;
  }

  const { expanded, size = 12 }: Props = $props();
</script>

<svg
  class="mx-chevron"
  class:mx-chevron--expanded={expanded}
  viewBox="0 0 12 12"
  width={size}
  height={size}
  aria-hidden="true"
  focusable="false"
>
  <path
    d="M4.5 2.5L8 6l-3.5 3.5"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>

<style>
  .mx-chevron {
    flex: none;
  }

  .mx-chevron--expanded {
    rotate: 90deg;
  }
</style>
