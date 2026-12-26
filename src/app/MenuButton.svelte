<script lang="ts">
  import type { AppMenu } from '@/features/menu';
  import { t } from '@/i18n';

  let menu = $state<AppMenu | null>(null);
  let open = $state(false);
  let button: HTMLButtonElement;

  let focusLast = $state(false);

  async function show(last = false): Promise<void> {
    focusLast = last;
    if (!menu) {
      const loaded = await import('@/features/menu/lazy/AppMenu.svelte');
      menu = loaded.default;
    }
    open = true;
  }

  function hide(refocus = true): void {
    open = false;
    if (refocus) button.focus();
  }

  function toggle(): void {
    if (open) hide();
    else void show();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (open) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      void show();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      void show(true);
    }
  }
</script>

<!-- NOTE: ボタン以外は自動で除外されないため、これが無いとメニューをドラッグしたときにウィンドウが移動する。 -->
<div class="mx-menubutton" data-tauri-drag-region="false">
  <button
    type="button"
    class="mx-menubutton__button"
    bind:this={button}
    aria-label={t.titlebar.menu}
    title={t.titlebar.menu}
    aria-haspopup="menu"
    aria-expanded={open}
    onclick={toggle}
    onkeydown={onKeydown}
  >
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
        <path d="M2 4h12" />
        <path d="M2 8h12" />
        <path d="M2 12h12" />
      </g>
    </svg>
  </button>

  {#if open && menu}
    {@const Menu = menu}
    <Menu onclose={hide} {focusLast} />
  {/if}
</div>

<style>
  .mx-menubutton {
    position: relative;
    align-self: stretch;
    display: flex;
    flex: none;
  }

  .mx-menubutton__button {
    display: grid;
    place-items: center;
    width: calc(var(--mx-titlebar-height) + var(--mx-space-2));
    padding: 0;
    border: none;
    background: none;
    color: var(--mx-color-fg-muted);
    cursor: default;
  }

  .mx-menubutton__button:hover,
  .mx-menubutton__button[aria-expanded='true'] {
    background: var(--mx-color-bg-hover);
    color: var(--mx-color-fg);
  }

  .mx-menubutton__button:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-menubutton__button:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: -2px;
  }
</style>
