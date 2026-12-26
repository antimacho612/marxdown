<script lang="ts">
  import type { Settings } from '@/platform';

  import ContentSample from './ContentSample.svelte';
  import EditorSample from './EditorSample.svelte';

  interface Props {
    sample: 'content' | 'editor';
    values: Settings;
  }

  let { sample, values }: Props = $props();
</script>

{#if sample === 'content'}
  <ContentSample palette={values['preview.theme']} />
{:else}
  <EditorSample
    palette={values['editor.theme']}
    fontFamily={values['editor.fontFamily']}
    fontSize={values['editor.fontSize']}
    lineHeight={values['editor.lineHeight']}
    letterSpacing={values['editor.letterSpacing']}
    ligatures={values['editor.fontLigatures']}
    showLineNumbers={values['editor.lineNumbers'] !== 'off'}
  />
{/if}
