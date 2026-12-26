<script lang="ts">
  import type { Snippet } from 'svelte';

  import ResetButton from './ResetButton.svelte';

  interface Props {
    children: Snippet;
    label: string;
    labelFor: string;
    tooltip: string;
    description: string;
    onReset?: (() => void) | undefined;
  }

  let { tooltip, labelFor, label, description, onReset, children }: Props = $props();
</script>

<div class="mx-settings__field">
  <label class="mx-settings__label" for={labelFor}>
    <span title={tooltip}>{label}</span>
    <p class="mx-settings__description">{description}</p>
  </label>

  <div class="mx-settings__control">
    {#if onReset}
      <ResetButton onClick={onReset} />
    {:else}
      <span class="mx-settings__reset-slot" aria-hidden="true"></span>
    {/if}
    {@render children()}
  </div>
</div>

<style>
  .mx-settings__field {
    flex: none;
    min-inline-size: 0;
    display: grid;
    grid-template-columns: 1fr var(--mx-control-column);
    align-items: start;
    gap: var(--mx-space-1) var(--mx-space-3);

    @media (max-width: 720px) {
      grid-template-columns: 1fr;
    }
  }

  .mx-settings__label {
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-1);
    color: var(--mx-color-fg);
    font-weight: 600;
  }

  .mx-settings__description {
    margin: 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
    line-height: 1.5;
  }

  .mx-settings__control {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--mx-space-2);
    min-inline-size: 0;
  }

  .mx-settings__reset-slot {
    flex: none;
    inline-size: var(--mx-control-height);
  }
</style>
