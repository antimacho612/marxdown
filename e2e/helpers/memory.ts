import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

const SCRIPT = path.resolve(here, '..', '..', 'scripts', 'measure-memory.ps1');

const DRIVER_PORT = 4444;

export const FIXTURES = path.resolve(here, '..', '..', 'bench', 'fixtures');

const REPORT_DIR = path.resolve(here, '..', '..', 'design', 'measurements');

/** NOTE: 既定の `performance.memory` は 100KB 単位に丸められ、更新間隔も長い。 */
export const MEMORY_PROBE_BROWSER_ARGUMENTS = '--enable-precise-memory-info';

export interface MemorySample {
  label: string;
  at: string;
  processMB: number;
  mainMB: number;
  webViewMB: number;
  byType: Record<string, number>;
  jsHeapMB: number | null;
  jsHeapTotalMB: number | null;
  domNodes: number | null;
  contentBlocks: number | null;
  blinkNodes: number | null;
  blinkDocuments: number | null;
  jsEventListeners: number | null;
}

interface ProcessMemory {
  Timestamp: string;
  Label: string;
  ProcessCount: number;
  MainMB: number;
  WebViewMB: number;
  TotalMB: number;
  ByType: Record<string, number>;
}

function processMemory(label: string): ProcessMemory {
  const out = execFileSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', SCRIPT, '-Label', label, '-Json'], {
    encoding: 'utf8',
  });
  return JSON.parse(out) as ProcessMemory;
}

type PageMemory = Pick<MemorySample, 'jsHeapMB' | 'jsHeapTotalMB' | 'domNodes' | 'contentBlocks'>;

export interface DomCounters {
  blinkNodes: number | null;
  blinkDocuments: number | null;
  jsEventListeners: number | null;
}

async function pageMemory(): Promise<PageMemory> {
  return browser.execute(() => {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number; totalJSHeapSize: number } })
      .memory;
    const mb = (bytes: number) => Math.round(bytes / 1024 / 102.4) / 10;
    return {
      jsHeapMB: memory ? mb(memory.usedJSHeapSize) : null,
      jsHeapTotalMB: memory ? mb(memory.totalJSHeapSize) : null,
      domNodes: document.querySelectorAll('*').length,
      contentBlocks: document.querySelectorAll('#mx-preview .mx-content > *').length,
    };
  });
}

function toSample(label: string, page: PageMemory, counters: DomCounters): MemorySample {
  const measured = processMemory(label);
  return {
    label,
    at: measured.Timestamp,
    processMB: measured.TotalMB,
    mainMB: measured.MainMB,
    webViewMB: measured.WebViewMB,
    byType: measured.ByType,
    ...page,
    ...counters,
  };
}

/** NOTE: CDP を使う計測では 1 往復あたり約 20MB の増加が現れるため、無効にできるようにする。 */
const USE_CDP = process.env['MX_MEMORY_CDP'] !== '0';

export async function sample(label: string): Promise<MemorySample> {
  const counters = USE_CDP ? await domCounters() : EMPTY_COUNTERS;
  return toSample(label, await pageMemory(), counters);
}

const EMPTY_COUNTERS: DomCounters = { blinkNodes: null, blinkDocuments: null, jsEventListeners: null };

export function sampleProcessOnly(label: string): MemorySample {
  return toSample(label, { jsHeapMB: null, jsHeapTotalMB: null, domNodes: null, contentBlocks: null }, EMPTY_COUNTERS);
}

async function cdp<T>(command: string, params: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${DRIVER_PORT}/session/${browser.sessionId}/ms/cdp/execute`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cmd: command, params }),
  });
  if (!response.ok) {
    throw new Error(`CDP ${command} が失敗した: ${response.status} ${await response.text()}`);
  }
  return ((await response.json()) as { value: T }).value;
}

/** NOTE: DOM のノードは Blink 側のヒープに置かれるため、切り離されたツリーは JS ヒープの値に現れない。 */
export async function domCounters(): Promise<DomCounters> {
  const counters = await cdp<{ documents: number; nodes: number; jsEventListeners: number }>('Memory.getDOMCounters');
  return {
    blinkNodes: counters.nodes,
    blinkDocuments: counters.documents,
    jsEventListeners: counters.jsEventListeners,
  };
}

/** NOTE: 1 回の GC では弱参照の解放と、それによって到達不能になったものの回収が同時に行われないため、2 回呼ぶ。 */
export async function forceGc(): Promise<void> {
  if (!USE_CDP) return;
  for (let i = 0; i < 2; i++) {
    await cdp('HeapProfiler.collectGarbage');
    await browser.pause(300);
  }
}

export async function simulateMemoryPressure(): Promise<void> {
  if (!USE_CDP) return;
  await cdp('Memory.simulatePressureNotification', { level: 'critical' });
  await browser.pause(2000);
}

/**
 * NOTE: このコマンドの後は `browser.execute` が返らなくなる。
 * 計測の最後に呼び、以降は `sampleProcessOnly()` で測る。
 */
export async function purgeJsMemory(): Promise<void> {
  if (!USE_CDP) return;
  await cdp('Memory.forciblyPurgeJavaScriptMemory');
  await browser.pause(1000);
}

export async function waitForPaintSettled(): Promise<number> {
  let last = -1;
  let stable = 0;

  await browser.waitUntil(
    async () => {
      const count = await browser.execute(() => document.querySelectorAll('#mx-preview .mx-content > *').length);
      stable = count === last ? stable + 1 : 0;
      last = count;
      return stable >= 4 && count > 0;
    },
    { timeout: 180_000, interval: 250, timeoutMsg: '段階的描画が終わらなかった' },
  );

  return last;
}

export function writeReport(
  samples: MemorySample[],
  notes: Record<string, unknown>,
  fileName = 'memory-oq18.json',
): string {
  const target = path.join(REPORT_DIR, fileName);
  mkdirSync(REPORT_DIR, { recursive: true });
  writeFileSync(target, `${JSON.stringify({ generatedAt: new Date().toISOString(), ...notes, samples }, null, 2)}\n`);
  return target;
}

export function printReport(samples: MemorySample[]): void {
  const rows = samples.map((s) => ({
    label: s.label,
    'process(MB)': s.processMB,
    'renderer(MB)': s.byType['renderer'] ?? '-',
    'gpu(MB)': s.byType['gpu-process'] ?? '-',
    'browser(MB)': s.byType['browser'] ?? '-',
    'jsHeap(MB)': s.jsHeapMB ?? '-',
    'jsHeapTotal(MB)': s.jsHeapTotalMB ?? '-',
    domNodes: s.domNodes ?? '-',
    blinkNodes: s.blinkNodes ?? '-',
    listeners: s.jsEventListeners ?? '-',
  }));
  console.table(rows);
}
