import { getPlatform, type RecentEntry } from '@/platform';

class RecentStore {
  entries = $state<RecentEntry[]>([]);
}

export const recentStore = new RecentStore();

export async function rememberRecent(path: string): Promise<void> {
  try {
    recentStore.entries = await getPlatform().files.pushRecent(path);
  } catch {
    // 記録に失敗しても、文書は開けている。
  }
}

export async function forgetRecent(path: string): Promise<void> {
  try {
    recentStore.entries = await getPlatform().files.removeRecent(path);
  } catch {
    // 失敗したときは、履歴に残したままにする。
  }
}
