<script lang="ts">
  import { tSettings } from '@/i18n/settings';

  import { paletteAttr } from '../../format';

  interface Props {
    palette: string;
  }

  let { palette }: Props = $props();
</script>

<div class="mx-settings__sample mx-settings__sample--content" data-mx-theme={paletteAttr(palette)}>
  <strong class="mx-settings__sample-heading">{tSettings.sampleHeading}</strong>
  <p class="mx-settings__sample-body">
    {tSettings.sampleBody}
    <code class="mx-settings__sample-code-chip">code</code>
  </p>
</div>

<style>
  .mx-settings__sample {
    flex: none;
    padding: var(--mx-space-3);
    border: 1px solid var(--mx-color-border-subtle);
    border-radius: var(--mx-radius-sm);
    /* NOTE: ここで指定しないと、上書きしたトークンが参照されずクロームの配色になる。 */
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    overflow-x: auto;
  }

  .mx-settings__sample--content {
    font-family: var(--mx-font-content);
    font-size: var(--mx-font-size-content);
    line-height: var(--mx-line-height);
  }

  .mx-settings__sample-heading {
    display: block;
    font-size: 1.25em;
  }

  .mx-settings__sample-body {
    margin: var(--mx-space-2) 0 0;
  }

  .mx-settings__sample-code-chip {
    padding: 0 0.3em;
    border-radius: var(--mx-radius-sm);
    background: color-mix(in srgb, var(--mx-color-code-builtin) 14%, var(--mx-color-bg));
    color: var(--mx-color-code-builtin);
    font-family: var(--mx-font-code);
    font-size: 0.9em;
  }
</style>
