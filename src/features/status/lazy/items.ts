import { documentStore, ENCODINGS, reinterpret } from '@/features/document';
import { setMode } from '@/features/mode';
import { applyZoom, formatZoom, ZOOM_STEPS } from '@/features/preview';
import { viewStore } from '@/features/view';
import { t } from '@/i18n';
import type { Encoding, ViewMode } from '@/platform';

import type { StatusMenuKind } from '../props';

export interface StatusMenuItem {
  id: Encoding | ViewMode | number;
  label: string;
  checked: boolean;
  run: () => void;
}

/** TODO: WYSIWYG（F-MODE-04）を実装したら追加する。 */
const MODES: readonly ViewMode[] = ['preview', 'edit', 'split'];

/** 浮動小数の丸めで `0.67` が一致しないことがある。 */
const ZOOM_EPSILON = 1e-6;

export function statusMenuItems(kind: StatusMenuKind): StatusMenuItem[] {
  switch (kind) {
    case 'encoding': {
      return encodingItems();
    }
    case 'zoom': {
      return zoomItems();
    }
    default: {
      return modeItems();
    }
  }
}

function encodingItems(): StatusMenuItem[] {
  const current = documentStore.meta?.encoding;
  return ENCODINGS.map((encoding) => ({
    id: encoding,
    label: t.status.encoding[encoding],
    checked: encoding === current,
    run: () => void reinterpret(encoding),
  }));
}

function modeItems(): StatusMenuItem[] {
  return MODES.map((mode) => ({
    id: mode,
    label: t.status.mode[mode],
    checked: mode === viewStore.mode,
    run: () => void setMode(mode),
  }));
}

function zoomItems(): StatusMenuItem[] {
  return ZOOM_STEPS.map((zoom) => ({
    id: zoom,
    label: formatZoom(zoom),
    checked: Math.abs(zoom - viewStore.zoom) < ZOOM_EPSILON,
    run: () => void applyZoom(zoom),
  }));
}
