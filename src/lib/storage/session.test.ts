import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSessionOnly, SESSION_ONLY_KEY, setSessionOnly } from './session';

function fakeSessionStorage(options: { throws?: boolean } = {}): Map<string, string> {
  const store = new Map<string, string>();
  const fail = () => {
    throw new DOMException('blocked', 'SecurityError');
  };
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => (options.throws ? fail() : (store.get(key) ?? null)),
    setItem: (key: string, value: string) => (options.throws ? fail() : void store.set(key, value)),
    removeItem: (key: string) => (options.throws ? fail() : void store.delete(key)),
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('session-only switch', () => {
  it('is off by default', () => {
    fakeSessionStorage();

    expect(isSessionOnly()).toBe(false);
  });

  it('turns on for this tab and off again', () => {
    const store = fakeSessionStorage();

    setSessionOnly(true);
    expect(store.get(SESSION_ONLY_KEY)).toBe('true');
    expect(isSessionOnly()).toBe(true);

    setSessionOnly(false);
    expect(store.has(SESSION_ONLY_KEY)).toBe(false);
    expect(isSessionOnly()).toBe(false);
  });

  it('stays off and does not throw when the browser blocks session storage', () => {
    fakeSessionStorage({ throws: true });

    expect(isSessionOnly()).toBe(false);
    expect(() => setSessionOnly(true)).not.toThrow();
  });

  it('stays off when there is no session storage at all', () => {
    vi.stubGlobal('sessionStorage', undefined);

    expect(isSessionOnly()).toBe(false);
  });
});
