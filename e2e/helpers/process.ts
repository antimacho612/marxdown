import { execFileSync } from 'node:child_process';

const IMAGE = 'marxdown.exe';

export function isAppRunning(): boolean {
  try {
    const out = execFileSync('tasklist', ['/FI', `IMAGENAME eq ${IMAGE}`, '/NH'], { encoding: 'utf8' });
    return out.toLowerCase().includes(IMAGE);
  } catch {
    return true;
  }
}
