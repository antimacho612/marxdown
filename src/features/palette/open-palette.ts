let latest: object = {};

/** 読み込みを待つ間に別のパレットが選ばれたら、後から選ばれたほうだけを開く。 */
export async function openPaletteLazily(load: () => Promise<() => void>): Promise<void> {
  const own = {};
  latest = own;
  const open = await load();
  if (latest === own) open();
}

export async function openQuickOpenLazily(): Promise<void> {
  await openPaletteLazily(async () => {
    const { openQuickOpen } = await import('./lazy/quick-open');
    return openQuickOpen;
  });
}
