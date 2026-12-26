export async function openSettingsLazily(): Promise<void> {
  const { openSettings } = await import('./lazy/panel');
  await openSettings();
}
