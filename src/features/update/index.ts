import { getPlatform } from '@/platform';

export function installUpdateNotice(): () => void {
  return getPlatform().shell.onUpdateAvailable(async (info) => {
    const { notifyAvailable } = await import('./lazy/notice');
    await notifyAvailable(info);
  });
}

export async function checkForUpdatesLazily(): Promise<void> {
  const { checkForUpdates } = await import('./lazy/notice');
  await checkForUpdates();
}
