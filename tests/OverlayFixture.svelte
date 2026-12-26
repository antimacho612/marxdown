<script lang="ts">
  let { onclose }: { onclose: () => void } = $props();
</script>

<input aria-label="入力" />
<button type="button" onclick={onclose}>閉じる</button>
