<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';

  import { DEFAULT_SETTINGS, getPlatform, setPlatform, type Settings } from '@/platform';

  import { settingsStore } from '../store.svelte';
  import SettingsDialog from './SettingsDialog.svelte';

  const { Story } = defineMeta({
    title: 'シェル/設定',
    component: SettingsDialog,
    parameters: { layout: 'fullscreen' },
    args: { onclose: () => {} },
  });

  const BROKEN = {
    path: 'C:\\Users\\me\\AppData\\Roaming\\com.antimacho612.marxdown\\settings.json',
    message: 'expected `,` or `}` at line 3 column 1',
  };

  function seed(values: Partial<Settings>, broken: typeof BROKEN | null = null) {
    return () => {
      settingsStore.values = { ...DEFAULT_SETTINGS, ...values };
      const platform = getPlatform();
      setPlatform({
        ...platform,
        settings: {
          ...platform.settings,
          readSettings: () => Promise.resolve({ values: settingsStore.values, broken }),
          // Rust 側と同じく、`null` は既定値に直す。
          writeSettings: (patch) => {
            const merged = { ...settingsStore.values };
            for (const [key, value] of Object.entries(patch)) {
              Object.assign(merged, { [key]: value ?? DEFAULT_SETTINGS[key as keyof Settings] });
            }
            settingsStore.values = merged;
            return Promise.resolve(settingsStore.values);
          },
          openSettingsFile: () => Promise.resolve(),
          openThemesDir: () => Promise.resolve(),
          listUserThemes: () => Promise.resolve([]),
        },
      });
    };
  }
</script>

<Story name="既定値" loaders={[seed({})]} />

<Story
  name="調整済み"
  loaders={[
    seed({
      theme: 'dark',
      'preview.fontFamily': 'Noto Sans JP',
      'preview.fontSize': 18,
      'preview.lineHeight': 1.9,
      'preview.maxWidth': 80,
      'editor.fontFamily': 'Cascadia Code',
      'editor.fontSize': 15,
      'editor.rulers': [80, { column: 100, color: '#ff000080' }],
      'editor.wordWrap': 'bounded',
      'editor.minimap.enabled': true,
    }),
  ]}
/>

<Story name="配色を選んでいる" loaders={[seed({ 'preview.theme': 'solarized', 'editor.theme': 'dracula' })]} />

<Story name="配色が見つからない" loaders={[seed({ 'editor.theme': 'no-such-theme' })]} />

<Story name="折り返しを切っている" loaders={[seed({ 'editor.wordWrap': 'off', 'editor.lineNumbers': 'off' })]} />

<Story name="settings.json が壊れている" loaders={[seed({ theme: 'dark' }, BROKEN)]} />
