<script lang="ts">
  import { documentStore, type Notice, type NoticeAction } from '@/features/document';
  import { t } from '@/i18n';
  import CloseIcon from '@/lib/CloseIcon.svelte';

  const { notice }: { notice: Notice } = $props();

  function dismiss(): void {
    documentStore.notice = null;
  }

  function runAction(action: NoticeAction): void {
    dismiss();
    action.run();
  }
</script>

<div class="mx-notice mx-over-main mx-notice--{notice.level}" role={notice.level === 'info' ? 'status' : 'alert'}>
  <svg class="mx-notice__icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
    {#if notice.level === 'warning'}
      <path d="M8 2.2 15 14H1z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
      <path d="M8 6.4v3.2M8 11.6v.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
    {:else if notice.level === 'error'}
      <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.3" />
      <path
        d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4"
        fill="none"
        stroke="currentColor"
        stroke-width="1.3"
        stroke-linecap="round"
      />
    {:else}
      <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.3" />
      <path d="M8 7.2v4M8 4.6v.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
    {/if}
  </svg>

  <span class="mx-notice__message">{notice.message}</span>

  {#each notice.actions ?? [] as action (action.label)}
    <button type="button" class="mx-notice__action" onclick={() => runAction(action)}>
      {action.label}
    </button>
  {/each}

  <button type="button" class="mx-notice__close" aria-label={t.notice.dismiss} onclick={dismiss}>
    <CloseIcon />
  </button>
</div>

<style>
  .mx-notice {
    align-self: start;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: var(--mx-space-3);
    padding: var(--mx-space-2) var(--mx-space-4);
    border-left: 3px solid currentcolor;
    border-bottom: 1px solid var(--mx-color-border);
    background: var(--mx-color-bg-inset);
    font-size: var(--mx-font-size-ui);
    box-shadow: var(--mx-shadow-1);
    animation: mx-notice-in 150ms ease-out;
  }

  @keyframes mx-notice-in {
    from {
      opacity: 0;
      translate: 0 -4px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mx-notice {
      animation: none;
    }
  }

  .mx-notice__icon {
    flex: none;
  }

  .mx-notice__message {
    flex: 1;
    min-width: 0;
    user-select: text;
  }

  .mx-notice__action,
  .mx-notice__close {
    flex: none;
    color: inherit;
    font: inherit;
    background: none;
    border: none;
    cursor: pointer;
    border-radius: var(--mx-radius-sm);
  }

  .mx-notice__action {
    padding: 2px var(--mx-space-3);
    border: 1px solid currentcolor;
  }

  .mx-notice__close {
    display: flex;
    align-items: center;
    padding: var(--mx-space-1) var(--mx-space-2);
    color: var(--mx-color-fg-subtle);
  }

  .mx-notice__action:hover,
  .mx-notice__close:hover {
    background: color-mix(in srgb, currentcolor 12%, transparent);
  }

  .mx-notice__close:hover {
    color: var(--mx-color-fg);
  }

  .mx-notice__action:active,
  .mx-notice__close:active {
    background: color-mix(in srgb, currentcolor 20%, transparent);
  }

  .mx-notice__action:focus-visible,
  .mx-notice__close:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: 1px;
  }

  .mx-notice--info {
    color: var(--mx-color-fg-muted);
  }

  .mx-notice--info .mx-notice__message {
    color: var(--mx-color-fg);
  }

  .mx-notice--error {
    color: var(--mx-color-danger);
  }

  .mx-notice--warning {
    color: var(--mx-color-warning);
  }
</style>
