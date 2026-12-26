<!-- NOTE: 文字列と値が 1 対 1 で対応しないため、入力途中の文字列はここで保持する。 -->

<script lang="ts">
  import type { SettingKey } from '@/platform';

  import TextField from './TextField.svelte';

  interface Props {
    settingKey: SettingKey;
    label: string;
    description: string;
    value: string;
    placeholder: string;
    inputmode?: 'text' | 'numeric';
    /** 値として解釈できない入力の途中では `null` を返す。 */
    onInput: (raw: string) => string | null;
    onReset?: (() => void) | undefined;
  }

  const { settingKey, label, description, value, placeholder, inputmode = 'text', onInput, onReset }: Props = $props();

  // svelte-ignore state_referenced_locally
  let draft = $state(value);
  // svelte-ignore state_referenced_locally
  let pushed = $state(value);

  $effect(() => {
    if (value === pushed) return;
    draft = value;
    pushed = value;
  });

  function handle(raw: string): void {
    draft = raw;
    const committed = onInput(raw);
    if (committed !== null) pushed = committed;
  }
</script>

<TextField {settingKey} {label} {description} value={draft} {placeholder} {inputmode} onInput={handle} {onReset} />
