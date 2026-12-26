<!--
  NOTE: アイコンのマスター画像と同じ図形である。
  変更するときはマスターも直して `pnpm icons` を実行する。
-->
<script lang="ts">
  interface Props {
    size?: number;
  }

  const { size = 28 }: Props = $props();

  const uid = $props.id();
</script>

<svg
  class="mx-mark"
  viewBox="31.5 41.6 187.2 166.8"
  height={size}
  aria-hidden="true"
  focusable="false"
  xmlns="http://www.w3.org/2000/svg"
>
  <defs>
    <clipPath id="{uid}-cw"><rect x="-64" y="-64" width="192" height="384" /></clipPath>
    <clipPath id="{uid}-ce"><rect x="128" y="-64" width="192" height="384" /></clipPath>
    <linearGradient id="{uid}-b" gradientUnits="userSpaceOnUse" x1="48" y1="54" x2="112" y2="206">
      <stop offset="0" stop-color="#8e9dff" />
      <stop offset="0.45" stop-color="#5566ee" />
      <stop offset="1" stop-color="#2f35b4" />
    </linearGradient>
    <linearGradient id="{uid}-r" gradientUnits="userSpaceOnUse" x1="146" y1="62" x2="212" y2="208">
      <stop offset="0" stop-color="#ff8fa8" />
      <stop offset="0.45" stop-color="#f2506a" />
      <stop offset="1" stop-color="#b81c46" />
    </linearGradient>
    <linearGradient id="{uid}-y" x1="0.14" y1="0.02" x2="0.86" y2="0.98">
      <stop offset="0" stop-color="#ffe9a3" />
      <stop offset="0.5" stop-color="#ffc44a" />
      <stop offset="1" stop-color="#e8940e" />
    </linearGradient>
  </defs>

  <g fill="none" stroke-width="42.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M58.75 184.55 L58.75 68.89 L158 214.33" stroke="url(#{uid}-b)" clip-path="url(#{uid}-cw)" />
    <path d="M197.25 184.55 L197.25 68.89 L98 214.33" stroke="url(#{uid}-r)" clip-path="url(#{uid}-ce)" />
  </g>

  <circle cx="58.75" cy="68.89" r="27.22" fill="url(#{uid}-y)" />
  <circle cx="197.25" cy="68.89" r="21.4" fill="url(#{uid}-y)" />
</svg>

<style>
  .mx-mark {
    display: block;
    width: auto;
    flex: none;
  }
</style>
