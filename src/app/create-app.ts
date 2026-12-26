import { drain, isTracing } from '@/lib/trace';
import { setPlatform, type Platform } from '@/platform';

import { afterReady } from './startup/after-ready';
import { beforePaint } from './startup/before-paint';
import { paint } from './startup/paint';

export interface App {
  start: (renderShell: () => void) => Promise<void>;
  /** 登録したキーと購読をすべて外す。 */
  dispose: () => void;
}

/** 起動の順序は ADR-0010 による。本文を描く前に見た目を確定させ、描画に要らない IPC は `ready()` の後に置く。 */
export function createApp(platform: Platform): App {
  setPlatform(platform);

  const stops: (() => void)[] = [];
  let disposed = false;
  const keep = (stop: () => void): void => {
    if (disposed) stop();
    else stops.push(stop);
  };

  return {
    async start(renderShell) {
      const bootstrap = platform.lifecycle.getBootstrap();

      beforePaint(bootstrap, keep);
      await paint(platform, bootstrap, renderShell);

      if (isTracing()) await platform.lifecycle.reportTrace(drain());
      await platform.lifecycle.ready();

      afterReady(platform, bootstrap, keep);
    },
    dispose() {
      disposed = true;
      for (const stop of stops.splice(0)) stop();
    },
  };
}
