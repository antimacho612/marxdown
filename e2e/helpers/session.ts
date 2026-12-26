import path from 'node:path';

import { WORK_DIR, writeFile } from './fixtures';
import { seedSession } from './store';

export const RESTORED_FIRST = path.join(WORK_DIR, 'restored-a.md');
export const RESTORED_SECOND = path.join(WORK_DIR, 'restored-b.md');

export const RESTORED_ACTIVE = 1;

export function seedRestoredSession(): void {
  writeFile(RESTORED_FIRST, { content: '# restored-a\n\n1 枚目\n' });
  writeFile(RESTORED_SECOND, { content: '# restored-b\n\n2 枚目\n' });
  seedSession([RESTORED_FIRST, RESTORED_SECOND], RESTORED_ACTIVE);
}
