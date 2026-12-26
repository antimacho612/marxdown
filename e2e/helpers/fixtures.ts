import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const WORK_DIR = path.resolve(here, '..', '.work');

export const WORK_DOC = path.join(WORK_DIR, 'doc.md');

export type Eol = 'lf' | 'crlf';

export interface FixtureShape {
  content: string;
  eol?: Eol;
  bom?: boolean;
}

const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

export function toBytes({ content, eol = 'lf', bom = false }: FixtureShape): Buffer {
  const body = eol === 'crlf' ? content.replaceAll('\n', '\r\n') : content;
  const bytes = Buffer.from(body, 'utf8');
  return bom ? Buffer.concat([BOM, bytes]) : bytes;
}

export const DEFAULT_FIXTURE: FixtureShape = {
  content: '# E2E\n\n本文です。\n',
  eol: 'lf',
  bom: false,
};

export function resetWorkspace(shape: FixtureShape = DEFAULT_FIXTURE): void {
  rmSync(WORK_DIR, { recursive: true, force: true });
  mkdirSync(WORK_DIR, { recursive: true });
  writeFile(WORK_DOC, shape);
}

export function writeFile(target: string, shape: FixtureShape): void {
  writeFileSync(target, toBytes(shape));
}

/** NOTE: 文字列に変換すると EOL と BOM の変化を検出できない。 */
export function readBytes(target: string): Buffer {
  return readFileSync(target);
}
