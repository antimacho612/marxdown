import { documentStore } from '@/features/document';
import { tHelp } from '@/i18n/help';
import { getPlatform, type AppInfo, type BundledFile } from '@/platform';

export async function openPage(url: string): Promise<void> {
  try {
    await getPlatform().shell.openExternal(url);
  } catch (error) {
    console.warn('[marxdown] ページを開けなかった', error);
    documentStore.notice = { level: 'error', message: tHelp.openPageFailed };
  }
}

export async function openBundled(file: BundledFile): Promise<void> {
  try {
    await getPlatform().shell.openBundledFile(file);
  } catch (error) {
    console.warn('[marxdown] 同梱のライセンス文を開けなかった', error);
    documentStore.notice = { level: 'error', message: tHelp.openLicenseFailed };
  }
}

export async function appInfoOrNull(): Promise<AppInfo | null> {
  try {
    return await getPlatform().shell.appInfo();
  } catch (error) {
    console.warn('[marxdown] アプリの情報を取得できなかった', error);
    return null;
  }
}
