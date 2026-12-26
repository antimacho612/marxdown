<script lang="ts">
  import type { SettingKey } from '@/platform';

  import Field from './Field.svelte';

  interface Props {
    settingKey: SettingKey;
    label: string;
    description: string;
    value: string;
    placeholder?: string;
    inputmode?: 'text' | 'numeric';
    onInput: (value: string) => void;
    onReset?: (() => void) | undefined;
  }

  let {
    settingKey,
    label,
    description,
    value,
    placeholder = '',
    inputmode = 'text',
    onInput,
    onReset,
  }: Props = $props();

  const id = $props.id();
</script>

<Field {label} labelFor={id} tooltip={settingKey} {description} {onReset}>
  <input
    {id}
    type="text"
    class="mx-settings__text"
    spellcheck="false"
    autocomplete="off"
    {placeholder}
    {inputmode}
    {value}
    oninput={(e) => onInput(e.currentTarget.value)}
  />
</Field>

<style>
  .mx-settings__text {
    flex: 1;
    min-inline-size: 0;
    block-size: var(--mx-control-height);
    padding: var(--mx-space-1) var(--mx-space-2);
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    font: inherit;

    &:focus-visible {
      outline: 2px solid var(--mx-color-accent);
      outline-offset: 1px;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
</style>
