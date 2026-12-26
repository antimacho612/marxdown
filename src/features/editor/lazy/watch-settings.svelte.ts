import { settingsStore } from '@/features/settings';

export function watchEditorSettings(reapply: () => void): () => void {
  return $effect.root(() => {
    $effect(() => {
      void settingsStore.values;
      reapply();
    });
  });
}
