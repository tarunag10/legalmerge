import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UndoSlot, UNDO_TIMEOUT_MS } from './undo';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('UndoSlot', () => {
  it('gives the item back before the time is over', () => {
    const expired = vi.fn();
    const slot = new UndoSlot<string>(expired);

    slot.hold('letter');
    expect(slot.pending).toBe('letter');

    vi.advanceTimersByTime(UNDO_TIMEOUT_MS - 1);
    expect(slot.take()).toBe('letter');

    vi.advanceTimersByTime(10);
    expect(expired).not.toHaveBeenCalled();
    expect(slot.pending).toBeNull();
    expect(slot.take()).toBeNull();
  });

  it('expires after five seconds and drops the item', () => {
    const expired = vi.fn();
    const slot = new UndoSlot<string>(expired);

    slot.hold('letter');
    vi.advanceTimersByTime(UNDO_TIMEOUT_MS);

    expect(expired).toHaveBeenCalledWith('letter');
    expect(slot.pending).toBeNull();
    expect(slot.take()).toBeNull();
  });

  it('keeps only the newest item', () => {
    const expired = vi.fn();
    const slot = new UndoSlot<string>(expired);

    slot.hold('first');
    vi.advanceTimersByTime(2000);
    slot.hold('second');

    // The clock of the first item is gone, so it never expires.
    vi.advanceTimersByTime(3000);
    expect(expired).not.toHaveBeenCalled();
    expect(slot.pending).toBe('second');

    vi.advanceTimersByTime(2000);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledWith('second');
  });

  it('clears an item without a callback', () => {
    const expired = vi.fn();
    const slot = new UndoSlot<string>(expired);

    slot.hold('letter');
    slot.clear();
    vi.advanceTimersByTime(UNDO_TIMEOUT_MS * 2);

    expect(expired).not.toHaveBeenCalled();
    expect(slot.pending).toBeNull();
  });
});
