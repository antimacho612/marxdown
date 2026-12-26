import { documentStore } from '@/features/document';

export function watchOutline(changed: () => void): () => void {
  return $effect.root(() => {
    $effect(() => {
      void documentStore.outline;
      changed();
    });
  });
}
