<script lang="ts">
  import { formatZoom } from '@/features/preview';
  import { viewStore } from '@/features/view';
  import { shown } from '@/features/workspace';
  import { t } from '@/i18n';
  import CloseIcon from '@/lib/CloseIcon.svelte';
  import { runCommand, shortcutOf, type CommandId } from '@/lib/commands';
  import { splitPath } from '@/lib/path';
  import { formatShortcut } from '@/lib/shortcuts';
  import { statusMessage } from '@/lib/status-message.svelte';

  import StatusBarButton from './StatusBarButton.svelte';
  import StatusMenuButton from './StatusMenuButton.svelte';

  const meta = $derived(shown.session.meta);
  const message = $derived(statusMessage.current);
  const textStats = $derived(shown.textStats);
  const stats = $derived(shown.stats);

  const changes = $derived(viewStore.mode === 'edit' ? null : shown.session.changes);

  const cursor = $derived(viewStore.mode === 'preview' ? null : shown.cursor);

  const eol = $derived(shown.session.eol);
  const nextEol = $derived(shown.session.nextEol);

  const path = $derived.by(() => {
    const full = meta?.path ?? null;
    if (full === null) return null;
    const { dir, name } = splitPath(full);
    return { dir, name: full.slice(dir.length, dir.length + 1) + name };
  });

  function withShortcut(label: string, id: CommandId): string {
    const shortcut = shortcutOf(id);
    return shortcut === undefined ? label : `${label} (${formatShortcut(shortcut)})`;
  }

  async function copyPath(): Promise<void> {
    const full = shown.session.meta?.path;
    if (!full) return;
    try {
      await navigator.clipboard.writeText(full);
      statusMessage.show(t.status.pathCopied);
    } catch {
      statusMessage.show(t.status.pathCopyFailed);
    }
  }
</script>

<footer class="mx-statusbar">
  {#if meta}
    <StatusMenuButton kind="mode" label={t.status.mode[viewStore.mode]} title={t.status.modeSwitch} />
    <StatusMenuButton kind="encoding" label={t.status.encoding[meta.encoding]} title={t.status.encodingReinterpret} />
    {#if eol && nextEol}
      <StatusBarButton onclick={() => shown.session.toggleEol()} title={t.status.eolConvert(nextEol)}>
        {eol.toUpperCase()}
      </StatusBarButton>
    {/if}
    {#if meta.bom}<span>BOM</span>{/if}
    {#if meta.readonly}<span>{t.status.readonly}</span>{/if}
    {#if cursor}
      <span class="mx-statusbar__cursor mx-statusbar__optional">{t.status.cursor(cursor.line, cursor.column)}</span>
    {/if}
    {#if textStats}
      <span class="mx-statusbar__optional">{t.status.chars(textStats.chars)}</span>
      <span class="mx-statusbar__optional">{t.status.readingTime(textStats.readingMinutes)}</span>
    {/if}
  {/if}

  {#if meta && viewStore.mode === 'split'}
    <StatusBarButton
      aria-pressed={viewStore.scrollSync}
      onclick={() => (viewStore.scrollSync = !viewStore.scrollSync)}
      title={t.split.toggleSync}
    >
      ⇄ {viewStore.scrollSync ? t.split.syncOn : t.split.syncOff}
    </StatusBarButton>
  {/if}

  {#if changes}
    <span class="mx-statusbar__changes">
      <StatusBarButton onclick={() => runCommand('changes.next')} title={withShortcut(t.changes.next, 'changes.next')}>
        {t.changes.count(changes.count)}
      </StatusBarButton>
      <StatusBarButton onclick={() => runCommand('changes.clear')} title={t.changes.clear} aria-label={t.changes.clear}>
        <CloseIcon />
      </StatusBarButton>
    </span>
  {/if}

  {#if path}
    <StatusBarButton class="mx-statusbar__path" onclick={() => void copyPath()} title={t.status.pathCopy}>
      <!-- prettier-ignore -->
      <!-- NOTE: 2 つの span の間に空白を入れると、パスに無い空白が `textContent` に混ざる。 -->
      <span class="mx-statusbar__path-dir">{path.dir}</span><span class="mx-statusbar__path-name">{path.name}</span>
    </StatusBarButton>
  {/if}

  <!-- NOTE: `aria-live` は後から現れた領域を読み上げないため、空でも要素を残す。 -->
  <span class="mx-statusbar__message" role="status">
    {#key message}
      <span class="mx-statusbar__message-text">{message ?? ''}</span>
    {/key}
  </span>

  {#if import.meta.env.DEV && stats}
    <span>{stats.blocks} blocks</span>
    <span>{t.status.parsedIn(stats.parseMs)}</span>
    <span>{t.status.paintedIn(stats.paintMs)}</span>
  {/if}

  {#if meta}
    <StatusMenuButton kind="zoom" label={formatZoom(viewStore.zoom)} title={t.status.zoomSelect} />
  {/if}
</footer>

<style>
  .mx-statusbar {
    grid-area: statusbar;
    display: flex;
    align-items: center;
    gap: var(--mx-space-4);
    padding-inline: var(--mx-space-4);
    border-top: 1px solid var(--mx-color-border-subtle);
    background: var(--mx-color-bg-subtle);
    color: var(--mx-color-fg-muted);
    font-size: var(--mx-font-size-ui-sm);
    white-space: nowrap;
    min-width: 0;
    overflow: hidden;
  }

  /* NOTE: `container-type` を付けると `position: fixed` のメニューの基準がこの要素に変わるため、ビューポート幅で判定する。 */
  @media (width < 580px) {
    .mx-statusbar__optional {
      display: none;
    }
  }

  .mx-statusbar__changes {
    align-self: stretch;
    display: flex;
    flex: none;
  }

  .mx-statusbar :global(.mx-statusbar__path) {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
  }

  .mx-statusbar__path-dir {
    flex: 0 100 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .mx-statusbar__path-name {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /* NOTE: 右揃えにすると行頭側が溢れ、`text-overflow` が機能しない。 */
  .mx-statusbar__message {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    justify-content: flex-end;
  }

  .mx-statusbar__message-text {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    animation: mx-status-message-in 150ms ease-out;
  }

  @keyframes mx-status-message-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mx-statusbar__message-text {
      animation: none;
    }
  }

  .mx-statusbar__cursor {
    font-variant-numeric: tabular-nums;
  }
</style>
