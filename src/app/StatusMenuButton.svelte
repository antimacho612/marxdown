<!-- NOTE: ステータスバーの `overflow: hidden` で切り取られないよう、パネルは `position: fixed` で置く。 -->
<script lang="ts">
  import type { StatusMenu, StatusMenuAnchor, StatusMenuKind } from '@/features/status';

  import StatusBarButton from './StatusBarButton.svelte';

  interface Props {
    kind: StatusMenuKind;
    label: string;
    title: string;
  }

  const { kind, label, title }: Props = $props();

  let menu = $state<StatusMenu | null>(null);
  let open = $state(false);
  let button = $state<HTMLButtonElement>();

  let anchor = $state<StatusMenuAnchor | null>(null);

  async function show(): Promise<void> {
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const alignRight = rect.left + rect.width / 2 > globalThis.innerWidth / 2;
    anchor = {
      side: alignRight ? 'right' : 'left',
      inset: alignRight ? globalThis.innerWidth - rect.right : rect.left,
      bottom: globalThis.innerHeight - rect.top,
    };

    if (!menu) {
      const loaded = await import('@/features/status/lazy/StatusMenu.svelte');
      menu = loaded.default;
    }
    open = true;
  }

  function hide(refocus = true): void {
    open = false;
    if (refocus) button?.focus();
  }

  function toggle(): void {
    if (open) hide();
    else void show();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (open) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      void show();
    }
  }
</script>

<span class="mx-statusmenubutton">
  <StatusBarButton
    bind:element={button}
    {title}
    aria-haspopup="menu"
    aria-expanded={open}
    onclick={toggle}
    onkeydown={onKeydown}
  >
    {label}
  </StatusBarButton>

  {#if open && menu && anchor}
    {@const Menu = menu}
    <Menu {kind} {anchor} onclose={hide} />
  {/if}
</span>

<style>
  .mx-statusmenubutton {
    position: relative;
    display: inline-flex;
    align-self: stretch;
    flex: none;
  }
</style>
