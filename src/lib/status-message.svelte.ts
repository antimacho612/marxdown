export const STATUS_MESSAGE_MS = 3000;

class StatusMessage {
  #current = $state<string | null>(null);
  #timer: ReturnType<typeof setTimeout> | null = null;

  get current(): string | null {
    return this.#current;
  }

  show(message: string): void {
    this.clear();
    this.#current = message;
    this.#timer = setTimeout(() => {
      this.clear();
    }, STATUS_MESSAGE_MS);
  }

  clear(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#current = null;
  }
}

/** ステータスバーに一定時間だけ表示する文言。 */
export const statusMessage = new StatusMessage();
