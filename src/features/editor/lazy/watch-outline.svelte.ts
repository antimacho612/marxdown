import { shown } from '@/features/workspace';

export function watchOutline(changed: () => void): () => void {
  return $effect.root(() => {
    $effect(() => {
      void shown.outline;
      changed();
    });
  });
}
