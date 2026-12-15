import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeCspViolation, installCspReporter } from './csp-report';

describe('CSP reporting', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names the directive and the blocked address', () => {
    expect(
      describeCspViolation({
        effectiveDirective: 'script-src',
        blockedURI: 'https://example.test/x.js',
      }),
    ).toBe('Content Security Policy blocked https://example.test/x.js (script-src)');
    expect(describeCspViolation({ violatedDirective: 'connect-src' })).toBe(
      'Content Security Policy blocked unknown (connect-src)',
    );
  });

  it('writes a violation to the console and stops on cleanup', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const target = new EventTarget();
    const stop = installCspReporter(target);

    const violation = new Event('securitypolicyviolation') as unknown as Record<string, unknown>;
    violation.effectiveDirective = 'script-src';
    violation.violatedDirective = 'script-src';
    violation.blockedURI = 'https://example.test/x.js';
    violation.sourceFile = 'https://legalmerge.test/';
    violation.lineNumber = 12;

    target.dispatchEvent(violation as unknown as Event);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toContain('script-src');

    stop();
    target.dispatchEvent(violation as unknown as Event);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
