<script lang="ts">
  import { onMount, tick } from 'svelte';

  import { formatShortcut, splitShortcutKeys } from '@/lib/shortcuts';

  import type { AppMenuProps } from '../props';
  import { buildMenu, type MenuAction, type MenuSubmenu } from './items';

  const { onclose, focusLast }: AppMenuProps = $props();

  const HOVER_OPEN_MS = 150;
  const HOVER_CLOSE_MS = 300;
  const EDGE_MARGIN = 8;

  const groups = $derived(buildMenu());

  let panel: HTMLElement;
  let subPanel = $state<HTMLElement | null>(null);

  let openSub = $state<string | null>(null);
  let subPlaced = $state<{ left: number; top: number } | null>(null);

  let openTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  function clearTimers(): void {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
  }

  function rowsOf(menu: HTMLElement): HTMLElement[] {
    return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(
      (el) => el.closest('[role="menu"]') === menu && !el.hasAttribute('data-mx-inline'),
    );
  }

  function currentMenu(): HTMLElement {
    return (document.activeElement?.closest<HTMLElement>('[role="menu"]') ?? panel) as HTMLElement;
  }

  function stepsOf(el: Element | null): HTMLElement[] {
    const row = el?.closest('.mx-menu__stepper');
    return row ? [...row.querySelectorAll<HTMLElement>('[role="menuitem"]')] : [];
  }

  function move(step: number): void {
    const menu = currentMenu();
    const list = rowsOf(menu);
    if (list.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    const index = list.indexOf(stepsOf(active)[0] ?? (active as HTMLElement));
    const next = (index + step + list.length) % list.length;
    list[next]?.focus();
  }

  function focusEdge(last: boolean, menu: HTMLElement = currentMenu()): void {
    const list = rowsOf(menu);
    (last ? list.at(-1) : list[0])?.focus();
  }

  onMount(() => {
    focusEdge(focusLast, panel);
    return clearTimers;
  });

  function triggerOf(id: string): HTMLElement | null {
    return panel.querySelector<HTMLElement>(`[data-mx-submenu="${CSS.escape(id)}"]`);
  }

  /** NOTE: 親メニューは `overflow-y: auto` で切り取るため、`position: fixed` で置く。 */
  async function openSubmenu(id: string, focusFirst: boolean): Promise<void> {
    clearTimers();
    if (openSub !== id) {
      openSub = id;
      subPlaced = null;
      await tick();
      const trigger = triggerOf(id);
      if (!trigger || !subPanel) return;

      const parent = panel.getBoundingClientRect();
      const row = trigger.getBoundingClientRect();
      const box = subPanel.getBoundingClientRect();
      const fitsRight = parent.right + box.width <= globalThis.innerWidth - EDGE_MARGIN;
      const left = fitsRight ? parent.right : Math.max(EDGE_MARGIN, parent.left - box.width);
      const padding = (subPanel.firstElementChild?.getBoundingClientRect().top ?? box.top) - box.top;
      const top = Math.max(EDGE_MARGIN, Math.min(row.top - padding, globalThis.innerHeight - box.height - EDGE_MARGIN));
      subPlaced = { left, top };
      await tick();
    }
    if (focusFirst && subPanel) {
      const first = rowsOf(subPanel)[0];
      (first ?? subPanel).focus();
    }
  }

  function closeSubmenu(refocus = false): void {
    clearTimers();
    if (openSub === null) return;
    const id = openSub;
    const hadFocus = subPanel?.contains(document.activeElement) ?? false;
    openSub = null;
    subPlaced = null;
    if (refocus || hadFocus) triggerOf(id)?.focus();
  }

  function hover(id: string | null): void {
    clearTimeout(openTimer);
    if (id !== null && id === openSub) {
      clearTimeout(closeTimer);
      return;
    }
    if (id !== null) {
      openTimer = setTimeout(() => void openSubmenu(id, false), HOVER_OPEN_MS);
    }
    if (openSub !== null) {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        closeSubmenu();
      }, HOVER_CLOSE_MS);
    }
  }

  function activate(item: MenuAction): void {
    onclose(false);
    item.run();
  }

  function step(item: MenuAction, disabled: boolean): void {
    if (!disabled) item.run();
  }

  function onSubmenuClick(event: MouseEvent, item: MenuSubmenu): void {
    // NOTE: `Enter` / `Space` によるクリックは `detail` が 0 になる。
    void openSubmenu(item.id, event.detail === 0);
  }

  function onKeydown(event: KeyboardEvent): void {
    const active = document.activeElement as HTMLElement | null;
    const inSub = subPanel?.contains(active) ?? false;
    const steps = stepsOf(active);

    switch (event.key) {
      case 'Escape': {
        event.stopPropagation();
        if (inSub) closeSubmenu(true);
        else onclose();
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
      case 'ArrowRight': {
        const submenu = active?.dataset.mxSubmenu;
        if (submenu !== undefined) {
          void openSubmenu(submenu, true);
        } else if (steps.length > 0) {
          steps[Math.min(steps.indexOf(active as HTMLElement) + 1, steps.length - 1)]?.focus();
        }
        break;
      }
      case 'ArrowLeft': {
        if (steps.length > 0 && steps.indexOf(active as HTMLElement) > 0) {
          steps[steps.indexOf(active as HTMLElement) - 1]?.focus();
        } else if (inSub) {
          closeSubmenu(true);
        }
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

  function hint(item: MenuAction): string {
    return item.shortcut === undefined ? item.label : `${item.label} (${formatShortcut(item.shortcut)})`;
  }
</script>

<svelte:window onresize={() => closeSubmenu()} />

{#snippet action(item: MenuAction, onpointerenter?: () => void)}
  <button
    type="button"
    role="menuitem"
    tabindex="-1"
    class="mx-menu__item"
    title={item.title}
    onclick={() => activate(item)}
    {onpointerenter}
  >
    <span class="mx-menu__label">{item.label}</span>
    <!-- NOTE: `direction: rtl` と `dir="ltr"` を同じ要素に置くとパスが並べ替わるため、`<bdi>` で分ける。 -->
    {#if item.detail}<span class="mx-menu__detail"><bdi dir="ltr">{item.detail}</bdi></span>{/if}
    {#if item.shortcut}
      <span class="mx-menu__shortcut">
        {#each splitShortcutKeys(item.shortcut) as key (key)}<kbd>{key}</kbd>{/each}
      </span>
    {/if}
  </button>
{/snippet}

<div class="mx-menu" role="menu" tabindex="-1" bind:this={panel} onkeydown={onKeydown} onscroll={() => closeSubmenu()}>
  {#each groups as group (group.id)}
    <div class="mx-menu__group" role="group">
      {#each group.items as item (item.id)}
        {#if item.kind === 'action'}
          {@render action(item, () => hover(null))}
        {:else if item.kind === 'submenu'}
          <button
            type="button"
            role="menuitem"
            tabindex="-1"
            class="mx-menu__item"
            aria-haspopup="menu"
            aria-expanded={openSub === item.id}
            data-mx-submenu={item.id}
            onclick={(event) => onSubmenuClick(event, item)}
            onpointerenter={() => hover(item.id)}
            onpointerleave={() => clearTimeout(openTimer)}
          >
            <span class="mx-menu__label">{item.label}</span>
            <svg
              class="mx-menu__chevron"
              viewBox="0 0 16 16"
              width="12"
              height="12"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M6 3.5 10.5 8 6 12.5"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
              />
            </svg>
          </button>

          {#if openSub === item.id}
            <div
              class="mx-menu mx-menu--sub"
              role="menu"
              aria-label={item.label}
              tabindex="-1"
              bind:this={subPanel}
              style:left="{subPlaced?.left ?? 0}px"
              style:top="{subPlaced?.top ?? 0}px"
              style:visibility={subPlaced ? 'visible' : 'hidden'}
              onpointerenter={() => clearTimeout(closeTimer)}
            >
              {#each item.items as sub (sub.id)}
                {@render action(sub)}
              {/each}
              {#if item.items.length === 0 && item.empty}
                <p class="mx-menu__empty">{item.empty}</p>
              {/if}
            </div>
          {/if}
        {:else}
          <div
            class="mx-menu__item mx-menu__stepper"
            role="group"
            aria-label={item.label}
            onpointerenter={() => hover(null)}
          >
            <span class="mx-menu__label" aria-hidden="true">{item.label}</span>
            <span class="mx-menu__steps">
              <button
                type="button"
                role="menuitem"
                tabindex="-1"
                class="mx-menu__step"
                aria-label={item.decrease.label}
                title={hint(item.decrease)}
                aria-disabled={item.atMin}
                onclick={() => step(item.decrease, item.atMin)}
              >
                −
              </button>
              <button
                type="button"
                role="menuitem"
                tabindex="-1"
                class="mx-menu__step mx-menu__step--value"
                aria-label="{item.value} {item.reset.label}"
                title={hint(item.reset)}
                data-mx-inline
                onclick={() => step(item.reset, false)}
              >
                {item.value}
              </button>
              <button
                type="button"
                role="menuitem"
                tabindex="-1"
                class="mx-menu__step"
                aria-label={item.increase.label}
                title={hint(item.increase)}
                aria-disabled={item.atMax}
                data-mx-inline
                onclick={() => step(item.increase, item.atMax)}
              >
                +
              </button>
            </span>
          </div>
        {/if}
      {/each}
    </div>
  {/each}
</div>

<style>
  .mx-menu {
    position: absolute;
    top: 100%;
    inset-inline-start: var(--mx-space-1);
    z-index: 40;

    width: 22rem;
    max-width: calc(100vw - 2 * var(--mx-space-4));
    max-height: calc(100vh - var(--mx-titlebar-height) - var(--mx-space-4));
    overflow-y: auto;

    padding: var(--mx-space-1) 0;
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius);
    background: var(--mx-color-bg-subtle);
    box-shadow: var(--mx-shadow-1);
    font-size: var(--mx-font-size-ui);
  }

  .mx-menu--sub {
    position: fixed;
    inset-inline-start: auto;
    z-index: 41;
    width: max-content;
    min-width: 12rem;
    max-width: min(22rem, calc(100vw - 16px));
    max-height: calc(100vh - 16px);
  }

  .mx-menu:focus {
    outline: none;
  }

  .mx-menu__group + .mx-menu__group {
    border-top: 1px solid var(--mx-color-border-subtle);
    margin-top: var(--mx-space-1);
    padding-top: var(--mx-space-1);
  }

  .mx-menu__item {
    display: flex;
    align-items: center;
    gap: var(--mx-space-3);
    width: 100%;
    min-height: 1.875rem;
    padding: var(--mx-space-1) var(--mx-space-3);
    border: none;
    background: none;
    color: var(--mx-color-fg);
    font: inherit;
    font-size: var(--mx-font-size-ui);
    text-align: start;
    cursor: default;
  }

  .mx-menu__label {
    max-width: 70%;
    flex: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mx-menu__detail {
    flex: 1;
    min-width: 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    direction: rtl;
    text-align: start;
  }

  .mx-menu__shortcut {
    display: inline-flex;
    gap: var(--mx-space-1);
    margin-inline-start: auto;
    flex: none;
    color: var(--mx-color-fg-subtle);
  }

  .mx-menu__chevron {
    margin-inline-start: auto;
    flex: none;
    color: var(--mx-color-fg-subtle);
  }

  button.mx-menu__item:hover,
  .mx-menu__item[aria-expanded='true'] {
    background: var(--mx-color-bg-hover);
  }

  button.mx-menu__item:active {
    background: var(--mx-color-bg-inset);
  }

  :is(button.mx-menu__item:hover, .mx-menu__item[aria-expanded='true'])
    :is(.mx-menu__detail, .mx-menu__shortcut, .mx-menu__chevron) {
    color: var(--mx-color-fg-muted);
  }

  .mx-menu__item:focus,
  .mx-menu__step:focus {
    outline: none;
    background: var(--mx-color-bg-hover);
    box-shadow: var(--mx-current-marker);
  }

  .mx-menu__steps {
    display: inline-flex;
    margin-inline-start: auto;
    flex: none;
    border: 1px solid var(--mx-color-border-subtle);
    border-radius: var(--mx-radius);
    overflow: hidden;
  }

  .mx-menu__step {
    min-width: 2rem;
    padding: 0 var(--mx-space-2);
    border: none;
    background: none;
    color: var(--mx-color-fg);
    font: inherit;
    font-variant-numeric: tabular-nums;
    cursor: default;
  }

  .mx-menu__step--value {
    min-width: 3.5rem;
    border-inline: 1px solid var(--mx-color-border-subtle);
  }

  .mx-menu__step:hover {
    background: var(--mx-color-bg-hover);
  }

  .mx-menu__step:active {
    background: var(--mx-color-bg-inset);
  }

  .mx-menu__step[aria-disabled='true'] {
    color: var(--mx-color-fg-subtle);
    background: none;
  }

  .mx-menu__empty {
    margin: 0;
    padding: var(--mx-space-1) var(--mx-space-3);
    color: var(--mx-color-fg-subtle);
  }
</style>
