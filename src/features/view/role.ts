import type { Bootstrap, WindowRole } from '@/platform';

let role: WindowRole = 'main';

export function initWindowRole(bootstrap: Pick<Bootstrap, 'role'> | null): void {
  role = bootstrap?.role ?? 'main';
}

export function windowRole(): WindowRole {
  return role;
}

export function isSatellite(): boolean {
  return role === 'satellite';
}
