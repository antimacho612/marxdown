<!-- NOTE: `shape-rendering: crispEdges` は、高 DPI 環境で線が表示されなくなるため使わない。 -->
<script lang="ts">
  import { viewStore } from '@/features/view';
  import { t } from '@/i18n';

  import CaptionButton from './CaptionButton.svelte';
  import { closeWindow, minimizeWindow, toggleMaximizeWindow, trackSnapLayoutsTarget } from './window';

  const maximized = $derived(viewStore.maximized);

  let maximizeButton = $state<HTMLButtonElement>();

  $effect(() => {
    if (!maximizeButton) return;
    return trackSnapLayoutsTarget(maximizeButton);
  });
</script>

<div class="mx-caption">
  <CaptionButton label={t.titlebar.minimize} onClick={minimizeWindow}>
    <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
      <path d="M0 5h10" fill="none" stroke="currentColor" stroke-width="1" />
    </svg>
  </CaptionButton>

  <CaptionButton
    label={maximized ? t.titlebar.restore : t.titlebar.maximize}
    hovered={viewStore.maximizeHovered}
    bind:element={maximizeButton}
    onClick={toggleMaximizeWindow}
  >
    {#if maximized}
      <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
        <g fill="none" stroke="currentColor" stroke-width="1">
          <path d="M2.5 2.5V0.5h7v7h-2" />
          <rect x="0.5" y="2.5" width="7" height="7" />
        </g>
      </svg>
    {:else}
      <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
        <rect x="0.5" y="0.5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1" />
      </svg>
    {/if}
  </CaptionButton>

  <CaptionButton close label={t.titlebar.close} onClick={closeWindow}>
    <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true" focusable="false">
      <path d="M0.5 0.5l9 9M9.5 0.5l-9 9" fill="none" stroke="currentColor" stroke-width="1" />
    </svg>
  </CaptionButton>
</div>

<style>
  .mx-caption {
    display: flex;
    align-self: stretch;
    flex: none;
  }
</style>
