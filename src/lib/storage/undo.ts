/** How long a deleted item can be brought back. */
export const UNDO_TIMEOUT_MS = 5000;

/**
 * Keep one deleted item for a short time. The clock starts when the item is
 * held. A second delete replaces the first, so only one undo is ever offered.
 */
export class UndoSlot<T> {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private value: T | null = null;

  constructor(
    private readonly onExpire: (value: T) => void,
    private readonly timeoutMs: number = UNDO_TIMEOUT_MS,
  ) {}

  /** Keep an item and start the clock. */
  hold(value: T): void {
    this.stopClock();
    this.value = value;
    this.timer = setTimeout(() => {
      const expired = this.value;
      this.value = null;
      this.timer = null;
      if (expired !== null) this.onExpire(expired);
    }, this.timeoutMs);
  }

  /** Take the item back. Returns null when the time is over. */
  take(): T | null {
    const value = this.value;
    this.clear();
    return value;
  }

  /** Drop the item and its clock, without a callback. */
  clear(): void {
    this.value = null;
    this.stopClock();
  }

  /** The item that can still be brought back. */
  get pending(): T | null {
    return this.value;
  }

  private stopClock(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
