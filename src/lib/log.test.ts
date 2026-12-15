import { beforeEach, describe, expect, it } from 'vitest';
import { clearLogEvents, logEvent, MAX_LOG_EVENTS, recentLogEvents, redactLogText } from './log';

beforeEach(() => {
  clearLogEvents();
});

describe('redactLogText', () => {
  it('removes control characters and emails and links', () => {
    expect(redactLogText('user jane@example.com\nsee https://example.test/a')).toBe(
      'user [email] see [url]',
    );
  });

  it('caps the length', () => {
    expect(redactLogText('x'.repeat(500)).length).toBeLessThanOrEqual(120);
  });
});

describe('logEvent', () => {
  it('keeps only the last 50 events', () => {
    for (let i = 0; i < 60; i += 1) logEvent(`event:${i}`);
    const events = recentLogEvents();
    expect(events).toHaveLength(MAX_LOG_EVENTS);
    expect(events[0]).toBe('event:10');
    expect(events[events.length - 1]).toBe('event:59');
  });

  it('adds redacted fields and returns a copy', () => {
    logEvent('merge:failed', { message: 'mail a@b.co', rows: 3 });
    const events = recentLogEvents();
    expect(events).toEqual(['merge:failed message=mail [email] rows=3']);
    events.push('changed');
    expect(recentLogEvents()).toHaveLength(1);
  });

  it('clears the log', () => {
    logEvent('app:started');
    clearLogEvents();
    expect(recentLogEvents()).toEqual([]);
  });
});
