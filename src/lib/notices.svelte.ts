export interface NoticeAction {
  label: string;
  run: () => void;
}

export interface Notice {
  level: 'info' | 'warning' | 'error';
  message: string;
  actions?: NoticeAction[];
}

/** 画面の上部に出す通知。1 件だけを表示し、後から出したものが前のものを置き換える。 */
class NoticeStore {
  current = $state<Notice | null>(null);
}

export const noticeStore = new NoticeStore();
