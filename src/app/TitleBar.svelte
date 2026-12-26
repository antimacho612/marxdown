<script lang="ts">
  import type { Snippet } from 'svelte';

  import { isSatellite } from '@/features/view';
  import { t } from '@/i18n';

  import MenuButton from './MenuButton.svelte';
  import WindowControls from './WindowControls.svelte';

  interface Props {
    center?: Snippet | undefined;
  }

  const { center }: Props = $props();
</script>

<header class="mx-titlebar" data-tauri-drag-region="deep">
  {#if !isSatellite()}
    <MenuButton />
  {/if}

  <div class="mx-titlebar__center">
    {#if center}
      {@render center()}
    {:else}
      <span class="mx-titlebar__name">{t.app.name}</span>
    {/if}
  </div>

  <WindowControls />
</header>

<style>
  /* NOTE: 本文が DOM 上で先に来るため、メニューのパネルを手前に表示するにはここで `z-index` を指定する。 */
  .mx-titlebar {
    grid-area: titlebar;
    position: relative;
    z-index: 40;
    display: flex;
    align-items: stretch;
    border-bottom: 1px solid var(--mx-color-border-subtle);
    background: var(--mx-color-bg-subtle);
    font-size: var(--mx-font-size-ui);
    min-width: 0;
  }

  /* NOTE: 無いとタブが縮まず、ウィンドウ操作ボタンを画面外へ押し出す。 */
  .mx-titlebar__center {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--mx-space-2);
    padding-inline: var(--mx-space-2);
  }

  .mx-titlebar__name {
    font-weight: 600;
    white-space: nowrap;
  }
</style>
