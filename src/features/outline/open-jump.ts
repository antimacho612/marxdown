export async function openJumpLazily(): Promise<void> {
  const { openJumpPalette } = await import('./lazy/jump-palette');
  openJumpPalette();
}
