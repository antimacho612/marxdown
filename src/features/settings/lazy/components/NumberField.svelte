<script lang="ts">
  import { SETTINGS_SCHEMA, type NumericKey } from '@/platform';

  import Field from './Field.svelte';

  interface Props {
    settingKey: NumericKey;
    label: string;
    description: string;
    value: number;
    step: number;
    onInput: (value: number) => void;
    onReset?: (() => void) | undefined;
  }

  let { settingKey, label, description, value, step, onInput, onReset }: Props = $props();

  const id = $props.id();

  const range = $derived(SETTINGS_SCHEMA[settingKey]);

  function handleInput(event: Event & { currentTarget: HTMLInputElement }): void {
    const next = event.currentTarget.valueAsNumber;
    if (Number.isNaN(next)) {
      return;
    }

    if (next < range.min || next > range.max) {
      return;
    }

    onInput(next);
  }
</script>

<Field {label} labelFor={id} tooltip={settingKey} {description} {onReset}>
  <input
    {id}
    type="number"
    class="mx-settings__number"
    min={range.min}
    max={range.max}
    {step}
    {value}
    oninput={handleInput}
  />
</Field>

<style>
  .mx-settings__number {
    flex: 1;
    min-inline-size: 0;
    block-size: var(--mx-control-height);
    padding: var(--mx-space-1) var(--mx-space-2);
    border: 1px solid var(--mx-color-border);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    font: inherit;
    font-variant-numeric: tabular-nums;

    &:focus-visible {
      outline: 2px solid var(--mx-color-accent);
      outline-offset: 1px;
    }

    &:disabled {
      opacity: 0.5;
    }
  }
</style>
