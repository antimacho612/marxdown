/// <reference types="vite/client" />

import type { Bootstrap } from '@/platform/bindings';

declare global {
  var __MARXDOWN_BOOTSTRAP__: Bootstrap | undefined;
  var __MARXDOWN_T4__: number | undefined;
}

export {};
