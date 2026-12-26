/** NOTE: `memory.e2e.ts` は最後に JS ヒープを破棄しページを読めなくするため、別のセッションで実行する。 */
import path from 'node:path';

import { Key } from 'webdriverio';

import { openViaForward } from '../helpers/app';
import { WORK_DIR, writeFile } from '../helpers/fixtures';
import {
  FIXTURES,
  forceGc,
  printReport,
  sample,
  waitForPaintSettled,
  writeReport,
  type MemorySample,
} from '../helpers/memory';

const TINY = { file: path.join(FIXTURES, 'tiny.md'), heading: 'tiny.md — LLM の短い回答を模したファイル' };

describe('タブの開閉（N-PERF-06）', () => {
  const TABS = 10;

  it('10 枚開いて全部閉じたときの内訳を記録する', async () => {
    const samples: MemorySample[] = [];

    const copies = Array.from({ length: TABS }, (_, i) =>
      path.join(WORK_DIR, `tab-${String(i + 1).padStart(2, '0')}.md`),
    );
    for (const [i, target] of copies.entries()) {
      writeFile(target, { content: `# tab ${i + 1}\n\n${'本文。'.repeat(200)}\n` });
    }

    await openViaForward(TINY.file, TINY.heading);
    await waitForPaintSettled();
    await forceGc();
    samples.push(await sample('baseline'));

    for (const [i, target] of copies.entries()) {
      await openViaForward(target, `tab ${i + 1}`);
    }
    samples.push(await sample(`opened-${TABS}`));

    for (let i = 0; i < TABS; i++) {
      await browser.keys([Key.Control, 'w']);
      await browser.pause(400);
    }
    samples.push(await sample('closed'));

    await forceGc();
    samples.push(await sample('closed-after-gc'));

    printReport(samples);
    writeReport(samples, { scenario: 'tabs', tabs: TABS }, 'memory-tabs.json');

    const baseline = samples[0];
    const after = samples[3];
    expect(after?.blinkNodes ?? 0).toBeLessThanOrEqual((baseline?.blinkNodes ?? 0) + 50);
    expect(after?.jsEventListeners ?? 0).toBeLessThanOrEqual((baseline?.jsEventListeners ?? 0) + 5);
  });
});
