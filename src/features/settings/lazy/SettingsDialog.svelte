<script module lang="ts">
  let lastCategory: CategoryId = 'application';
</script>

<script lang="ts">
  import { onMount } from 'svelte';

  import type ThemeFieldComponent from '@/features/theme/lazy/ThemeField.svelte';
  import { tSettings } from '@/i18n/settings';
  import CloseIcon from '@/lib/CloseIcon.svelte';
  import { DEFAULT_SETTINGS, getPlatform, type SettingKey, type SettingsProblem } from '@/platform';

  import { settingsStore } from '../store.svelte';
  import { changeSetting } from './change';
  import {
    ListField,
    Navigation,
    NumberField,
    RadioGroup,
    Section,
    SelectField,
    TextField,
    ToggleField,
  } from './components';
  import { buildLayout, type CategoryId, type FieldEntry } from './layout';
  import { createRulerMemory, rulerColumn } from './rulers';
  import type SampleComponent from './samples/Sample.svelte';

  const { onclose }: { onclose: () => void } = $props();

  const values = $derived(settingsStore.values);

  let broken = $state<SettingsProblem | null>(null);

  let dialog: HTMLDialogElement;

  let category = $state(lastCategory);

  $effect(() => {
    lastCategory = category;
  });

  const LAYOUT = buildLayout();
  const CATEGORIES = LAYOUT.map(({ id, label }) => ({ id, label }));

  const entries = $derived(LAYOUT.find((c) => c.id === category)?.entries ?? []);

  async function reload(): Promise<void> {
    try {
      const loaded = await getPlatform().settings.readSettings();
      broken = loaded.broken;
    } catch {
      // 読み直せなければ、直前の内容のまま開いておく。
    }
  }

  onMount(() => {
    dialog.showModal();
    void reload();
    focusFirstControl();
    const unwatch = getPlatform().settings.onSettingsChanged(() => void reload());

    return () => {
      unwatch();
      if (dialog.open) dialog.close();
    };
  });

  function focusFirstControl(): void {
    const pane = dialog.querySelector<HTMLElement>('.mx-settings__pane');
    (pane?.querySelector<HTMLElement>('input:checked') ?? pane?.querySelector<HTMLElement>('input, select'))?.focus();
  }

  function close(): void {
    onclose();
  }

  /** NOTE: 伝播を止めないと、背後の検索も同時に閉じる。 */
  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    event.preventDefault();
    close();
  }

  function onBackdropClick(event: MouseEvent): void {
    if (event.target === dialog) close();
  }

  /** NOTE: `editor.rulers` は毎回別のオブジェクトになるため、参照では比較できない。 */
  function customized(key: SettingKey): boolean {
    const current = values[key];
    const initial = DEFAULT_SETTINGS[key];
    if (Array.isArray(current) && Array.isArray(initial)) {
      return current.length !== initial.length || current.some((value, index) => value !== initial[index]);
    }
    return current !== initial;
  }

  function resetOf(key: SettingKey): (() => void) | undefined {
    if (!customized(key)) return undefined;
    return () => {
      if (key === 'editor.rulers') rulerMemory.forget();
      changeSetting(key, null);
    };
  }

  function visible(entry: FieldEntry): boolean {
    return entry.visibleWhen?.(values) ?? true;
  }

  /** 使わないカテゴリで `sample` チャンクを読み込まないよう、必要になってから取得する。 */
  let Sample = $state<typeof SampleComponent | null>(null);

  /** 50 枚ぶんの色を `settings` の予算に含めないよう、別のチャンクから取得する。 */
  let ThemeField = $state<typeof ThemeFieldComponent | null>(null);

  $effect(() => {
    if (Sample === null && entries.some((entry) => entry.kind === 'sample')) {
      void import('./samples/Sample.svelte').then((module) => (Sample = module.default));
    }
    if (ThemeField === null && entries.some((entry) => entry.kind === 'field' && entry.widget === 'theme')) {
      void import('@/features/theme/lazy/ThemeField.svelte').then((module) => (ThemeField = module.default));
    }
  });

  type ListKey = Extract<FieldEntry, { widget: 'list' }>['key'];

  /** 縦罫線の色は画面に出さないため、桁を打ち直したときに引き継ぐ。 */
  const rulerMemory = createRulerMemory();

  function listText(key: ListKey): string {
    if (key === 'explorer.exclude' || key === 'editor.wordSegmenterLocales' || key === 'marp.themes')
      return values[key].join(', ');
    return values[key].map(rulerColumn).join(', ');
  }

  function onListInput(key: ListKey, raw: string): string | null {
    const parts = raw
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    if (key === 'explorer.exclude' || key === 'editor.wordSegmenterLocales' || key === 'marp.themes') {
      changeSetting(key, parts);
      return parts.join(', ');
    }

    // 入力の途中（`80, ` など）では適用しない。
    if (parts.some((part) => !/^\d+$/u.test(part))) return null;
    const columns = parts.map(Number);
    changeSetting(key, rulerMemory.restore(columns, values[key]));
    return columns.join(', ');
  }
</script>

<dialog
  class="mx-settings"
  aria-label={tSettings.title}
  bind:this={dialog}
  onkeydown={onKeydown}
  onclick={onBackdropClick}
  oncancel={(e) => {
    e.preventDefault();
    close();
  }}
>
  <header class="mx-settings__header">
    <h2 class="mx-settings__title">{tSettings.title}</h2>
    <button type="button" class="mx-settings__close" aria-label={tSettings.close} onclick={close}>
      <CloseIcon />
    </button>
  </header>

  {#if broken}
    <p class="mx-settings__broken" role="alert">{tSettings.readOnly}</p>
  {/if}

  <div class="mx-settings__body">
    <Navigation items={CATEGORIES} selected={category} onSelectionChange={(id) => (category = id)} />

    <fieldset class="mx-settings__pane" disabled={broken !== null}>
      {#each entries as entry, index (index)}
        {#if entry.kind === 'section'}
          <Section label={entry.label} />
        {:else if entry.kind === 'sample'}
          {#if Sample}
            <Sample sample={entry.sample} {values} />
          {/if}
        {:else if visible(entry)}
          {@render field(entry)}
        {/if}
      {/each}
    </fieldset>
  </div>
</dialog>

{#snippet field(entry: FieldEntry)}
  {@const description = entry.description ?? ''}
  {#if entry.widget === 'text'}
    <TextField
      settingKey={entry.key}
      label={entry.label}
      {description}
      value={values[entry.key]}
      placeholder={entry.placeholder ?? ''}
      onInput={(value) => changeSetting(entry.key, value)}
      onReset={resetOf(entry.key)}
    />
  {:else if entry.widget === 'number'}
    <NumberField
      settingKey={entry.key}
      label={entry.label}
      {description}
      value={values[entry.key]}
      step={entry.step}
      onInput={(value) => changeSetting(entry.key, value)}
      onReset={resetOf(entry.key)}
    />
  {:else if entry.widget === 'select'}
    <SelectField
      settingKey={entry.key}
      label={entry.label}
      {description}
      labels={entry.labels}
      value={values[entry.key]}
      onChange={(value) => changeSetting(entry.key, value)}
      onReset={resetOf(entry.key)}
    />
  {:else if entry.widget === 'theme'}
    {#if ThemeField}
      <ThemeField
        surface={entry.key === 'preview.theme' ? 'preview' : 'editor'}
        label={entry.label}
        {description}
        value={values[entry.key]}
        onChange={(value) => changeSetting(entry.key, value)}
        onReset={resetOf(entry.key)}
      />
    {/if}
  {:else if entry.widget === 'toggle'}
    <ToggleField
      settingKey={entry.key}
      label={entry.label}
      description={`${description}${tSettings.defaultValue(DEFAULT_SETTINGS[entry.key])}`}
      checked={values[entry.key]}
      onChange={(checked) => changeSetting(entry.key, checked)}
    />
  {:else if entry.widget === 'radio'}
    <RadioGroup
      settingKey={entry.key}
      label={entry.label}
      {description}
      labels={entry.labels}
      value={values[entry.key]}
      onChange={(value) => changeSetting(entry.key, value)}
    />
  {:else if entry.widget === 'list'}
    <ListField
      settingKey={entry.key}
      label={entry.label}
      {description}
      value={listText(entry.key)}
      placeholder={entry.placeholder}
      inputmode={entry.key === 'editor.rulers' ? 'numeric' : 'text'}
      onInput={(raw) => onListInput(entry.key, raw)}
      onReset={resetOf(entry.key)}
    />
  {/if}
{/snippet}

<style>
  .mx-settings {
    width: min(880px, calc(100vw - 4rem));
    height: min(620px, calc(100vh - 6rem));
    padding: 0;
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius);
    background: var(--mx-color-bg-subtle);
    box-shadow: var(--mx-shadow-1);
    font-family: var(--mx-font-ui);
    font-size: var(--mx-font-size-ui);
    color: var(--mx-color-fg);

    flex-direction: column;

    &[open] {
      display: flex;
    }

    &::backdrop {
      background: rgb(0 0 0 / 35%);
    }

    &[open],
    &[open]::backdrop {
      animation: mx-settings-in 100ms ease-out;
    }

    &:focus {
      outline: none;
    }
  }

  @keyframes mx-settings-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mx-settings[open],
    .mx-settings[open]::backdrop {
      animation: none;
    }
  }

  .mx-settings__header {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--mx-space-2);
    padding: var(--mx-space-3) var(--mx-space-3) var(--mx-space-3) var(--mx-space-6);
    border-bottom: 1px solid var(--mx-color-border-subtle);
  }

  .mx-settings__title {
    flex: 1;
    margin: 0;
    font-size: var(--mx-font-size-ui);
    font-weight: 600;
  }

  .mx-settings__close {
    flex: none;
    display: grid;
    place-items: center;
    inline-size: var(--mx-control-height);
    block-size: var(--mx-control-height);
    border: none;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-fg-muted);
    font: inherit;
    cursor: default;

    &:hover {
      background: var(--mx-color-bg-hover);
      color: var(--mx-color-fg);
    }

    &:active {
      background: var(--mx-color-bg-inset);
    }
  }

  .mx-settings__broken {
    flex: none;
    margin: 0;
    padding: var(--mx-space-2) var(--mx-space-4);
    border-bottom: 1px solid var(--mx-color-border-subtle);
    background: var(--mx-color-bg-inset);
    color: var(--mx-color-danger);
  }

  .mx-settings__body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 10rem 1fr;
  }

  .mx-settings__pane {
    min-width: 0;
    min-inline-size: 0;
    overflow-y: auto;
    margin: 0;
    padding: var(--mx-space-6) var(--mx-space-8) var(--mx-space-10);
    border: none;
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-5);
  }

  /* NOTE: `{@render}` で渡された要素は Svelte の静的解析から見えない。 */
  .mx-settings__pane > :global(*) {
    flex: none;
  }

  .mx-settings button:focus-visible {
    outline: 2px solid var(--mx-color-accent);
    outline-offset: 1px;
  }

  .mx-settings :disabled {
    opacity: 0.5;
  }
</style>
