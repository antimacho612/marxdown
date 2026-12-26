import { openPaletteLazily } from '@/features/palette';

export async function openJumpLazily(): Promise<void> {
  await openPaletteLazily(async () => {
    const { openJumpPalette } = await import('./lazy/jump-palette');
    return openJumpPalette;
  });
}
