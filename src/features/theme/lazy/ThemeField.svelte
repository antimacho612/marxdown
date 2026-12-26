<!-- NOTE: エディターの配色は Monaco のマウント時にしか注入されないため、見本のためにここでも適用する。 -->

<script lang="ts">
  import Field from '@/features/settings/lazy/components/Field.svelte';
  import { tSettings } from '@/i18n/settings';
  import { getPlatform } from '@/platform';

  import type { Surface } from '../inject';
  import { applyTheme, listThemes, refreshUserThemes } from './catalog';
  import type { ThemeSummary } from './preset';

  interface Props {
    surface: Surface;
    label: string;
    description: string;
    value: string;
    onChange: (value: string) => void;
    onReset?: (() => void) | undefined;
  }

  let { surface, label, description, value, onChange, onReset }: Props = $props();

  const id = $props.id();

  let themes = $state<ThemeSummary[]>([]);
  let ready = $state(false);

  $effect(() => {
    let live = true;
    void refreshUserThemes().then(() => {
      if (!live) return;
      themes = listThemes();
      ready = true;
      return null;
    });
    return () => {
      live = false;
    };
  });

  $effect(() => {
    applyTheme(surface, value);
  });

  const groups = $derived(
    [
      { label: tSettings.paletteGroups.user, items: pick((theme) => theme.user) },
      {
        label: tSettings.paletteGroups.both,
        items: pick((theme) => !theme.user && theme.scheme === undefined),
      },
      { label: tSettings.paletteGroups.light, items: pick((theme) => !theme.user && theme.scheme === 'light') },
      { label: tSettings.paletteGroups.dark, items: pick((theme) => !theme.user && theme.scheme === 'dark') },
    ].filter((group) => group.items.length > 0),
  );

  /** NOTE: 選択肢に無いと、`<select>` の表示が実際の値とずれる。 */
  const missing = $derived(ready && value !== 'default' && themes.every((theme) => theme.id !== value) ? value : null);

  function pick(match: (theme: ThemeSummary) => boolean): ThemeSummary[] {
    return themes.filter(match).toSorted((a, b) => a.label.localeCompare(b.label, 'en'));
  }
</script>

<Field {label} labelFor={id} tooltip={`${surface}.theme`} {description} {onReset}>
  <select {id} class="mx-settings__select" {value} onchange={(e) => onChange(e.currentTarget.value)}>
    <option value="default">{tSettings.paletteDefault}</option>
    {#if missing !== null}
      <option value={missing}>{tSettings.paletteMissing(missing)}</option>
    {/if}
    {#each groups as group (group.label)}
      <optgroup label={group.label}>
        {#each group.items as theme (theme.id)}
          <option value={theme.id}>{theme.label}</option>
        {/each}
      </optgroup>
    {/each}
  </select>
</Field>

<div class="mx-settings__theme-actions">
  <button type="button" class="mx-settings__file" onclick={() => void getPlatform().settings.openThemesDir()}>
    {tSettings.openThemes}
  </button>
</div>

<style>
  .mx-settings__theme-actions {
    display: flex;
    justify-content: flex-end;
  }

  .mx-settings__file {
    padding: var(--mx-space-1) var(--mx-space-2);
    border: 1px solid transparent;
    border-radius: var(--mx-radius-sm);
    background: none;
    color: var(--mx-color-accent);
    font: inherit;
    cursor: pointer;

    &:hover {
      background: var(--mx-color-bg-hover);
    }

    &:focus-visible {
      outline: 2px solid var(--mx-color-accent);
      outline-offset: 1px;
    }
  }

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
