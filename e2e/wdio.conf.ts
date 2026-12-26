import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { APP, describePage } from './helpers/app';
import { resetWorkspace } from './helpers/fixtures';
import { seedRestoredSession } from './helpers/session';
import { clearSession, readSession } from './helpers/store';

const here = path.dirname(fileURLToPath(import.meta.url));

const NATIVE_DRIVER = path.join(here, '.drivers', 'msedgedriver.exe');

const TAURI_DRIVER_PORT = 4444;

let driver: ChildProcess | null = null;

/** NOTE: 常駐中のプロセスがあると、argv を転送して終了するためセッションを張れない（ADR-0004 / ADR-0007）。 */
function assertNoRunningInstance(): void {
  let out: string;
  try {
    out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq marxdown.exe', '/NH'], { encoding: 'utf8' });
  } catch {
    return;
  }
  if (!out.toLowerCase().includes('marxdown.exe')) return;

  throw new Error(
    'Marxdown が既に起動している。単一インスタンス（ADR-0004）なので、' +
      'この状態では E2E のセッションが張れない。' +
      'トレイから終了するか `taskkill /IM marxdown.exe /F` してから再実行すること。',
  );
}

/** NOTE: WebView2 のプロセスはアプリの終了より遅れて終わり、残ると次のセッションがそちらに接続する可能性があるため、子も終了させる。 */
function killLeftoverInstances(): void {
  try {
    execFileSync('taskkill', ['/IM', 'marxdown.exe', '/T', '/F'], { stdio: 'ignore' });
  } catch {
    // 対象のプロセスが無いときも失敗する。
  }
}

function assertPrerequisites(): void {
  if (!existsSync(APP)) {
    throw new Error(`実行ファイルが無い: ${APP}\n先に \`pnpm build:app\` を実行すること。`);
  }
  if (!existsSync(NATIVE_DRIVER)) {
    throw new Error(`msedgedriver が無い: ${NATIVE_DRIVER}\n揃え方は e2e/README.md を読むこと。`);
  }
  assertNoRunningInstance();
}

export const config: WebdriverIO.Config = {
  runner: 'local',
  specs: [path.join(here, 'specs', '**', '*.e2e.ts')],

  exclude: [path.join(here, 'specs', 'memory.e2e.ts'), path.join(here, 'specs', 'memory-tabs.e2e.ts')],

  /** 単一インスタンスのため、並列にすると片方が argv を転送して終了する。 */
  maxInstances: 1,

  capabilities: [
    {
      browserName: 'wry',
      /* NOTE: `args` は Chromium のスイッチとして解釈されるため、ファイルパスを渡せない（`helpers/app.ts`）。 */
      'tauri:options': { application: APP },
    } as WebdriverIO.Capabilities,
  ],

  framework: 'mocha',
  reporters: ['spec'],
  mochaOpts: {
    ui: 'bdd',
    timeout: 60_000,
  },

  logLevel: 'warn',
  hostname: '127.0.0.1',
  port: TAURI_DRIVER_PORT,

  onPrepare() {
    assertPrerequisites();

    driver = spawn('tauri-driver', ['--port', String(TAURI_DRIVER_PORT), '--native-driver', NATIVE_DRIVER], {
      stdio: [null, process.stdout, process.stderr],
      shell: true,
    });
  },

  beforeSession(_config: unknown, _capabilities: unknown, specs: string[]) {
    resetWorkspace();

    // アプリが引数なしで起動し記録から復元するため、起動前に作るか消しておく。
    if (specs.some((spec) => spec.endsWith('session.e2e.ts'))) {
      seedRestoredSession();
    } else {
      clearSession();
    }
  },

  async afterTest(_test: unknown, _context: unknown, { passed }: { passed: boolean }) {
    if (passed) return;
    console.log(`画面: ${await describePage()}\nstate.json の session: ${JSON.stringify(readSession(), null, 2)}`);
  },

  /** NOTE: `✕` ではプロセスが終わらず、残ると次のセッションが始まらない（ADR-0007）。 */
  afterSession() {
    killLeftoverInstances();
  },

  onComplete() {
    killLeftoverInstances();
    driver?.kill();
    driver = null;
  },
};
