<script lang="ts" generics="K extends EnumKey">
  import { settingChoices, type EnumKey, type Settings } from '@/platform';

  interface Props {
    settingKey: K;
    label: string;
    description: string;
    value: Settings[K];
    labels: Readonly<Partial<Record<Settings[K] & string, string>>>;
    onChange: (value: Settings[K]) => void;
  }

  let { settingKey, label, description, value, labels, onChange }: Props = $props();

  const name = $props.id();

  const options = $derived(
    settingChoices(settingKey).map((choice) => ({ value: choice, label: labels[choice] ?? choice })),
  );
</script>

<fieldset class="mx-settings__field">
  <div class="mx-settings__label">
    <legend>{label}</legend>
    <p class="mx-settings__description">{description}</p>
  </div>

  <div class="mx-settings__control">
    <span class="mx-settings__reset-slot" aria-hidden="true"></span>

    <div class="mx-settings__choices">
      {#each options as option (option.value)}
        <label class="mx-settings__choice">
          <input
            type="radio"
            {name}
            value={option.value}
            checked={value === option.value}
            onchange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      {/each}
    </div>
  </div>
</fieldset>

<style>
  .mx-settings__field {
    flex: none;
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: none;
    display: grid;
    grid-template-columns: 1fr var(--mx-control-column);
    align-items: start;
    gap: var(--mx-space-1) var(--mx-space-3);

    @media (max-width: 720px) {
      grid-template-columns: 1fr;
    }
  }

  .mx-settings__label {
    display: flex;
    flex-direction: column;
    gap: var(--mx-space-1);
    color: var(--mx-color-fg);
    font-weight: 600;
  }

  .mx-settings__description {
    margin: 0;
    color: var(--mx-color-fg-subtle);
    font-size: var(--mx-font-size-ui-sm);
    line-height: 1.5;
  }

  .mx-settings__control {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--mx-space-2);
    min-inline-size: 0;
  }

  .mx-settings__reset-slot {
    flex: none;
    inline-size: var(--mx-control-height);
  }

  .mx-settings__choices {
    position: relative;
    flex: 1;
    min-inline-size: 0;
    block-size: var(--mx-control-height);
    padding: 2px;
    display: flex;
    background: var(--mx-color-bg-inset);
    border-radius: var(--mx-radius);
  }

  .mx-settings__choice {
    position: relative;
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding-inline: var(--mx-space-2);
    border: 1px solid transparent;
    border-radius: var(--mx-radius-sm);
    color: var(--mx-color-fg-muted);
    font-weight: 500;
    user-select: none;
    cursor: pointer;

    input {
      position: absolute;
      width: 1px;
      height: 1px;
      opacity: 0;
      margin: 0;
    }

    &:has(input:checked) {
      border-color: var(--mx-color-border);
      background: var(--mx-color-bg);
      color: var(--mx-color-fg);
    }

    &:has(input:not(:checked):not(:disabled)):hover {
      color: var(--mx-color-fg);
    }

    &:has(input:focus-visible) {
      outline: 2px solid var(--mx-color-accent);
      outline-offset: 1px;
    }

    &:has(input:disabled) {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
</style>
