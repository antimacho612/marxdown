import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function identifier(): string {
  const conf = path.resolve(here, '..', '..', 'src-tauri', 'tauri.conf.json');
  const parsed: unknown = JSON.parse(readFileSync(conf, 'utf8'));
  const value = (parsed as { identifier?: unknown }).identifier;
  if (typeof value !== 'string') throw new TypeError('tauri.conf.json に identifier が無い');
  return value;
}

export function statePath(): string {
  const base = process.env['APPDATA'];
  if (base === undefined) throw new Error('APPDATA が無い（Windows 以外では動かない）');
  return path.join(base, identifier(), 'state.json');
}

interface StateFile {
  version: number;
  session?: { paths: string[]; active: number };
  [key: string]: unknown;
}

function read(): StateFile {
  const file = statePath();
  if (!existsSync(file)) return { version: 1, recent: [], zoom: 1, window: null };
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as StateFile;
  } catch {
    return { version: 1, recent: [], zoom: 1, window: null };
  }
}

function write(state: StateFile): void {
  const file = statePath();
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state), 'utf8');
}

export function seedSession(paths: string[], active: number): void {
  write({ ...read(), session: { paths, active } });
}

export function clearSession(): void {
  write({ ...read(), session: { paths: [], active: 0 } });
}

export function readSession(): { paths: string[]; active: number } {
  return read().session ?? { paths: [], active: 0 };
}
