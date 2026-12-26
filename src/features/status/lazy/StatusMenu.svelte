<script lang="ts">
  import { onMount } from 'svelte';

  import type { StatusMenuProps } from '../props';
  import { statusMenuItems, type StatusMenuItem } from './items';

  const { kind, anchor, onclose }: StatusMenuProps = $props();

  /** NOTE: `statusMenuItems` がストアを参照するため、定数にすると初期値しか反映されない。 */
  const items: StatusMenuItem[] = $derived(statusMenuItems(kind));

  let panel: HTMLElement;

  function buttons(): HTMLButtonElement[] {
    return [...panel.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
  }

  function move(step: number): void {
    const list = buttons();
    if (list.length === 0) return;
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const next = (index + step + list.length) % list.length;
    list[next]?.focus();
  }

  function focusEdge(last: boolean): void {
    const list = buttons();
    (last ? list.at(-1) : list[0])?.focus();
  }

  onMount(() => {
    const list = buttons();
    const current = items.findIndex((item) => item.checked);
    (list[current] ?? list[0])?.focus();
  });

  function activate(item: StatusMenuItem): void {
    onclose(false);
    item.run();
  }

  function onKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape': {
        event.stopPropagation();
        onclose();
        break;
      }
      case 'ArrowDown': {
        move(1);
        break;
      }
      case 'ArrowUp': {
        move(-1);
        break;
      }
      case 'Home': {
        focusEdge(false);
        break;
      }
      case 'End': {
        focusEdge(true);
        break;
      }
      case 'Tab': {
        move(event.shiftKey ? -1 : 1);
        break;
      }
      default: {
        return;
      }
    }
    event.preventDefault();
  }

  /** NOTE: ボタン自身を含めないと、開いた直後に閉じる。 */
  onMount(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panel.parentElement?.contains(target)) return;
      onclose(false);
    };
    document.addEventListener('pointerdown', onPointerDown, { capture: true });
    return () => document.removeEventListener('pointerdown', onPointerDown, { capture: true });
  });
</script>

<div
  class="mx-statusmenu"
  role="menu"
  tabindex="-1"
  style="{anchor.side}: {anchor.inset}px; bottom: {anchor.bottom}px"
  bind:this={panel}
  onkeydown={onKeydown}
>
  {#each items as item (item.id)}
    <button
      type="button"
      role="menuitemradio"
      aria-checked={item.checked}
      tabindex="-1"
      class="mx-statusmenu__item"
      onclick={() => activate(item)}
    >
      <span class="mx-statusmenu__check" aria-hidden="true">{item.checked ? '✓' : ''}</span>
      {item.label}
    </button>
  {/each}
</div>

<style>
  /* NOTE: ステータスバーは `overflow: hidden` のため、`fixed` で置く。 */
  .mx-statusmenu {
    position: fixed;
    z-index: 40;

    min-width: 10rem;
    max-height: 60vh;
    overflow-y: auto;

    padding: var(--mx-space-1) 0;
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius);
    background: var(--mx-color-bg-subtle);
    box-shadow: var(--mx-shadow-1);
    font-size: var(--mx-font-size-ui);
    color: var(--mx-color-fg);
  }

  .mx-statusmenu:focus {
    outline: none;
  }

  .mx-statusmenu__item {
    display: flex;
    align-items: baseline;
    gap: var(--mx-space-2);
    width: 100%;
    padding: var(--mx-space-1) var(--mx-space-3);
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--mx-font-size-ui);
    text-align: start;
    white-space: nowrap;
    cursor: default;
  }

  .mx-statusmenu__check {
    flex: none;
    width: 1em;
    color: var(--mx-color-accent);
  }

  .mx-statusmenu__item:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-statusmenu__item:focus {
    outline: none;
    background: var(--mx-color-bg-hover);
    box-shadow: inset 2px 0 0 var(--mx-color-accent);
  }
</style>
