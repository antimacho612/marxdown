import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MEMORY_PROBE_BROWSER_ARGUMENTS } from './helpers/memory';
import { config as base } from './wdio.conf';

const here = path.dirname(fileURLToPath(import.meta.url));

type PrepareHook = Exclude<NonNullable<WebdriverIO.Config['onPrepare']>, unknown[]>;

export const config: WebdriverIO.Config = {
  ...base,
  specs: [path.join(here, 'specs', 'memory.e2e.ts'), path.join(here, 'specs', 'memory-tabs.e2e.ts')],
  exclude: [],

  mochaOpts: {
    ...base.mochaOpts,
    timeout: 600_000,
  },

  /** WebView2 は初期化時に `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` を読む。 */
  onPrepare(...args: Parameters<PrepareHook>) {
    process.env['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS'] = MEMORY_PROBE_BROWSER_ARGUMENTS;
    const prepare = base.onPrepare;
    return typeof prepare === 'function' ? prepare(...args) : undefined;
  },
};
