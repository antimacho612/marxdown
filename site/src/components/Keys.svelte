<script lang="ts">
  const { keys }: { keys: string } = $props();

  const parts = $derived(keys.split(/\+(?=.)/));
</script>

<span class="keys">
  {#each parts as part, index (index)}
    {#if index > 0}<span aria-hidden="true">+</span>{/if}<kbd>{part}</kbd>
  {/each}
</span>
