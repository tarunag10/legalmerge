import { describe, expect, it } from 'vitest';
import { buildDiagnostics } from './diagnostics';

const fixed = {
  message: 'Cannot read properties of undefined',
  stack: 'Error: boom\n    at App.tsx:1:1',
  userAgent: 'Test Browser/1.0',
  appVersion: '1.2.3',
  at: new Date('2026-12-09T12:00:00Z'),
};

describe('buildDiagnostics', () => {
  it('includes the message, version, browser and time', () => {
    const text = buildDiagnostics(fixed);
    expect(text).toContain('Message: Cannot read properties of undefined');
    expect(text).toContain('Version: 1.2.3');
    expect(text).toContain('Browser: Test Browser/1.0');
    expect(text).toContain('Time: 2026-12-09T12:00:00.000Z');
    expect(text).toContain('at App.tsx:1:1');
  });

  it('states that no file content is included', () => {
    expect(buildDiagnostics(fixed)).toContain('no file content');
  });

  it('fills gaps instead of printing undefined', () => {
    const text = buildDiagnostics({ message: '' });
    expect(text).not.toContain('undefined');
    expect(text).toContain('Message: No message');
    expect(text).toContain('Version: unknown');
    expect(text).toContain('Browser: unknown');
    expect(text).toContain('(no stack)');
  });

  it('shortens a very long stack', () => {
    const text = buildDiagnostics({ message: 'x', stack: 'a'.repeat(9000) });
    expect(text).toContain('(shortened)');
    expect(text.length).toBeLessThan(9000);
  });

  it('keeps only the last 50 events', () => {
    const events = Array.from({ length: 60 }, (_, i) => `event ${i}`);
    const text = buildDiagnostics({ message: 'x', events });
    expect(text).toContain('event 59');
    expect(text).not.toContain('event 9\n');
  });

  it('uses a neutral title by default and takes a custom title', () => {
    expect(buildDiagnostics(fixed).startsWith('LegalMerge diagnostics')).toBe(true);
    expect(
      buildDiagnostics({ ...fixed, title: 'LegalMerge crash report' }).startsWith(
        'LegalMerge crash report',
      ),
    ).toBe(true);
  });

  it('has the same text for the same input', () => {
    expect(buildDiagnostics(fixed)).toBe(buildDiagnostics(fixed));
  });
});
