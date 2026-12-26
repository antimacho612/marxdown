import { listen, type EventCallback, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';

/** NOTE: `listen` は全ウィンドウ宛てのイベントも受け取るため、自分のウィンドウ宛てに限る。 */
export function listenHere<T>(event: string, handler: EventCallback<T>): Promise<UnlistenFn> {
  return listen<T>(event, handler, { target: getCurrentWebview().label });
}

/** NOTE: `listen` が解決する前に解除されることがある。 */
export function subscribe(start: () => Promise<UnlistenFn>): () => void {
  let dispose: UnlistenFn | null = null;
  let disposed = false;

  void start().then((un) => {
    if (disposed) un();
    else dispose = un;
    return un;
  });

  return () => {
    disposed = true;
    dispose?.();
  };
}
