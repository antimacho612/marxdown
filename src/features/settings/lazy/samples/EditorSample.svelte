<script lang="ts">
  import { tSettings } from '@/i18n/settings';

  import { formatFontFamily, paletteAttr } from '../../format';

  interface Props {
    palette: string;
    fontFamily: string;
    fontSize: number;
    lineHeight: number;
    letterSpacing: number;
    ligatures: boolean;
    showLineNumbers: boolean;
  }

  let { palette, fontFamily, fontSize, lineHeight, letterSpacing, ligatures, showLineNumbers }: Props = $props();

  const style = $derived(
    [
      `font-family:${font()}`,
      `font-size:${String(fontSize)}px`,
      `line-height:${String(lineHeight)}`,
      `letter-spacing:${String(letterSpacing)}px`,
      `font-variant-ligatures:${ligatures ? 'normal' : 'none'}`,
    ].join(';'),
  );

  function font(): string {
    const family = formatFontFamily(fontFamily);
    if (family === null) return 'var(--mx-font-code)';
    return `${family}, var(--mx-font-code-stack)`;
  }
</script>

<div class="mx-settings__sample mx-settings__sample--code" {style} data-mx-editor-theme={paletteAttr(palette)}>
  {#if showLineNumbers}
    <span class="mx-settings__sample-gutter" aria-hidden="true">1<br />2<br />3<br />4</span>
  {/if}
  <pre class="mx-settings__sample-code"><span class="mx-settings__syntax-structure"># {tSettings.sampleHeading}</span>

{tSettings.sampleBody}<span class="mx-settings__syntax-inline">`code`</span>
<span class="mx-settings__syntax-structure">-</span> {tSettings.sampleList}</pre>
</div>

<style>
  .mx-settings__sample {
    flex: none;
    padding: var(--mx-space-3);
    border: 1px solid var(--mx-color-border-subtle);
    border-radius: var(--mx-radius-sm);
    background: var(--mx-color-bg);
    color: var(--mx-color-fg);
    overflow-x: auto;
  }

  .mx-settings__sample--code {
    display: flex;
    gap: var(--mx-space-3);
  }

  .mx-settings__sample-gutter {
    flex: none;
    color: var(--mx-color-fg-subtle);
    text-align: end;
    font-variant-numeric: tabular-nums;
  }

  .mx-settings__sample-code {
    margin: 0;
    font: inherit;
    letter-spacing: inherit;
    white-space: pre;
  }

  .mx-settings__syntax-structure {
    color: var(--mx-color-code-function);
    font-weight: bold;
  }

  .mx-settings__syntax-inline {
    color: var(--mx-color-code-builtin);
  }
</style>
