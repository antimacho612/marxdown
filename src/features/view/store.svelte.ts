import { DEFAULT_PANES, SPLIT_DEFAULT, type Panes, type ViewMode } from '@/platform';

class ViewStore {
  mode = $state<ViewMode>('preview');

  zoom = $state(1);

  /**
   * NOTE: ドラッグ中の列幅は CSS 変数で反映する。
   * ここの値は `aria-valuenow` と永続化に使う。
   */
  split = $state(SPLIT_DEFAULT);

  scrollSync = $state(true);

  panes = $state<Panes>({ left: { ...DEFAULT_PANES.left }, right: { ...DEFAULT_PANES.right } });

  maximized = $state(false);

  /** NOTE: Snap Layouts の矩形には WebView のマウスイベントが届かない（`snap_layouts.rs`）。 */
  maximizeHovered = $state(false);
}

export const viewStore = new ViewStore();
