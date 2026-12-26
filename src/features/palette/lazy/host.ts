import { Overlay } from '@/lib/overlay';

/** 種類によらず 1 つだけ開く。 */
export const palette = new Overlay({ focus: 'input', closesOnEscape: true });
