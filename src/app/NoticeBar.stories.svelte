<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import NoticeBar from './NoticeBar.svelte';

  const { Story } = defineMeta({
    title: 'シェル/通知バー',
    component: NoticeBar,
    parameters: { layout: 'fullscreen' },
  });
</script>

<Story
  name="情報"
  args={{
    notice: {
      level: 'info',
      message: '既定のアプリで開きますか: C:/work/spec.pdf',
      actions: [
        { label: '開く', run: () => {} },
        { label: 'フォルダで表示', run: () => {} },
      ],
    },
  }}
/>

<Story name="警告" args={{ notice: { level: 'warning', message: '不明な引数: --foo' } }} />

<Story name="エラー" args={{ notice: { level: 'error', message: 'ファイルを開けませんでした: C:\\work\\a.md' } }} />

<Story
  name="選択肢つき"
  args={{
    notice: {
      level: 'warning',
      message: 'ファイルが外部で変更されました',
      actions: [
        { label: '再読み込み', run: () => {} },
        { label: '無視', run: () => {} },
      ],
    },
  }}
/>

<Story
  name="長いメッセージ"
  args={{
    notice: {
      level: 'error',
      message:
        '許可されていない場所のファイルです: C:\\Users\\someone\\very\\deep\\directory\\structure\\that\\keeps\\going\\document.md',
    },
  }}
/>
