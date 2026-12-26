export async function openCommandPaletteLazily(): Promise<void> {
  const { openCommandPalette } = await import('./lazy/command-palette');
  openCommandPalette();
}

export async function openQuickOpenLazily(): Promise<void> {
  const { openQuickOpen } = await import('./lazy/quick-open');
  openQuickOpen();
}
