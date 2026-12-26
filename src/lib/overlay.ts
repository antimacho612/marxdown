import { mount, unmount, type Component } from 'svelte';

import { bindKeys } from './shortcuts';

interface Opened {
  component: unknown;
  host: HTMLElement;
  opener: HTMLElement | null;
  dispose: () => void;
}

export interface OverlayOptions {
  /** 開いている間にもう一度開かれたとき、フォーカスを移す要素。 */
  focus: string;
  /** `<dialog>` を使わない部品では、Esc をこちらで受け取る。 */
  closesOnEscape?: boolean;
}

/** 本文の上に 1 つだけ重ねる画面。閉じると、開く前の要素へフォーカスを戻す。 */
export class Overlay {
  readonly #options: OverlayOptions;
  #opened: Opened | null = null;

  constructor(options: OverlayOptions) {
    this.#options = options;
  }

  open(component: Component<{ onclose: () => void }>): void {
    if (this.#opened?.component === component) {
      this.#refocus(this.#opened.host);
      return;
    }
    this.close();

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const host = document.createElement('div');
    // body の grid に行を増やさない。
    host.style.display = 'contents';
    document.body.append(host);

    const close = (): void => {
      this.close();
    };
    const instance = mount(component, { target: host, props: { onclose: close } });
    const unbind = this.#options.closesOnEscape === true ? bindKeys([{ key: 'Escape', run: close }]) : null;

    const dispose = (): void => {
      unbind?.();
      void unmount(instance);
      host.remove();
    };
    this.#opened = { component, host, opener, dispose };
  }

  close(): void {
    const opened = this.#opened;
    if (opened === null) return;

    this.#opened = null;
    opened.dispose();
    if (opened.opener?.isConnected === true) opened.opener.focus();
  }

  #refocus(host: HTMLElement): void {
    const target = host.querySelector<HTMLElement>(this.#options.focus);
    if (target instanceof HTMLInputElement) target.select();
    target?.focus();
  }
}
