import { existsSync } from 'node:fs';
import path from 'node:path';

import { openViaForward } from '../helpers/app';
import {
  FIXTURES,
  forceGc,
  printReport,
  purgeJsMemory,
  sample,
  sampleProcessOnly,
  simulateMemoryPressure,
  waitForPaintSettled,
  writeReport,
  type MemorySample,
} from '../helpers/memory';

const TINY = { file: path.join(FIXTURES, 'tiny.md'), heading: 'tiny.md — LLM の短い回答を模したファイル' };
const HUGE = { file: path.join(FIXTURES, 'huge.md'), heading: 'huge.md — 生成された巨大ドキュメント' };

const IDLE_MS = 60_000;

const CYCLES = Number(process.env['MX_MEMORY_CYCLES'] ?? 3);

describe('メモリ', () => {
  it('huge.md を描き切ってから tiny.md へ戻す往復を繰り返し、各点のメモリを記録する', async () => {
    for (const { file } of [TINY, HUGE]) {
      if (!existsSync(file)) throw new Error(`基準ファイルが無い: ${file}\n先に \`pnpm fixtures\` を実行すること。`);
    }

    const samples: MemorySample[] = [];

    await openViaForward(TINY.file, TINY.heading);
    await waitForPaintSettled();
    samples.push(await sample('baseline-tiny'));

    let blocks = 0;
    for (let cycle = 1; cycle <= CYCLES; cycle++) {
      await openViaForward(HUGE.file, HUGE.heading);
      blocks = await waitForPaintSettled();
      samples.push(await sample(`huge-painted-${cycle}`));

      await openViaForward(TINY.file, TINY.heading);
      await waitForPaintSettled();
      samples.push(await sample(`back-to-tiny-${cycle}`));

      await forceGc();
      samples.push(await sample(`after-gc-${cycle}`));
    }

    await browser.pause(IDLE_MS);
    samples.push(await sample('after-idle'));

    await simulateMemoryPressure();
    samples.push(await sample('after-pressure'));

    // 最後に置く。この後はページ側を読めない（`purgeJsMemory` の但し書き）。
    // 回収と「OS へ返す」を分けて見るためのもので、GC 後もプロセスが戻らない場合にどちらなのかがここで決まる。
    await purgeJsMemory();
    samples.push(sampleProcessOnly('after-purge'));

    printReport(samples);
    const report = writeReport(samples, { cycles: CYCLES, hugeBlocks: blocks, idleMs: IDLE_MS });

    expect(samples[0]?.jsHeapMB).not.toBe(null);
    expect(samples[1]?.jsHeapMB).toBeGreaterThan(samples[0]?.jsHeapMB ?? 0);
    console.log(`書き出した: ${report}`);
  });
});
