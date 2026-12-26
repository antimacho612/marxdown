<script lang="ts">
  interface Props {
    label: string;
  }

  let { label }: Props = $props();
</script>

<h3 class="mx-settings__section">{label}</h3>

<style>
  .mx-settings__section {
    margin: var(--mx-space-5) 0 0;
    padding-bottom: var(--mx-space-2);
    border-bottom: 1px solid var(--mx-color-border-subtle);
    font-size: var(--mx-font-size-ui);
    font-weight: 600;
    letter-spacing: 0.01em;
    color: var(--mx-color-fg-muted);

    &:first-child {
      margin-top: 0;
    }
  }
</style>
