<script lang="ts" generics="K extends EnumKey">
  import { settingChoices, type EnumKey, type Settings } from '@/platform';

  import Field from './Field.svelte';

  interface Props {
    settingKey: K;
    label: string;
    description: string;
    value: Settings[K];
    labels: Readonly<Partial<Record<Settings[K] & string, string>>>;
    onChange: (value: Settings[K]) => void;
    onReset?: (() => void) | undefined;
  }

  let { settingKey, label, description, value, labels, onChange, onReset }: Props = $props();

  const id = $props.id();

  const options = $derived(
    settingChoices(settingKey).map((choice) => ({ value: choice, label: labels[choice] ?? choice })),
  );
</script>

<Field {label} labelFor={id} tooltip={settingKey} {description} {onReset}>
  <select {id} class="mx-settings__select" {value} onchange={(e) => onChange(e.currentTarget.value as Settings[K])}>
    {#each options as option (option.value)}
      <option value={option.value}>{option.label}</option>
    {/each}
  </select>
</Field>

<style>
  .mx-settings__select {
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
    }
  }
</style>
