import { describe, expect, it } from 'vitest';
import {
  buildIssueUrl,
  buildSupportDiagnostics,
  DIAGNOSTICS_FILE_NAME,
  SUPPORT_ISSUES_URL,
} from './support';
import { APP_VERSION } from './version';

describe('buildIssueUrl', () => {
  it('links to GitHub issues with a prefilled template and version', () => {
    const url = new URL(buildIssueUrl({ appVersion: '1.2.3', userAgent: 'Test Browser/1.0' }));
    expect(`${url.origin}${url.pathname}`).toBe(SUPPORT_ISSUES_URL);
    expect(url.searchParams.get('title')).toBe('[Bug] ');
    const body = url.searchParams.get('body') ?? '';
    expect(body).toContain('### What happened');
    expect(body).toContain('### Steps to reproduce');
    expect(body).toContain('App version: 1.2.3');
    expect(body).toContain('Browser: Test Browser/1.0');
    expect(body).toContain('Do not paste the contents of your template or data file.');
  });

  it('falls back to the app version and an unknown browser', () => {
    const url = new URL(buildIssueUrl());
    const body = url.searchParams.get('body') ?? '';
    expect(body).toContain(`App version: ${APP_VERSION}`);
    expect(body).toContain('Browser: unknown');
  });
});

describe('buildSupportDiagnostics', () => {
  it('has the version, browser and recent events and no file content', () => {
    const text = buildSupportDiagnostics({
      appVersion: '1.2.3',
      userAgent: 'Test Browser/1.0',
      events: ['merge:finished documents=3 issues=0'],
      at: new Date('2026-12-15T10:00:00Z'),
    });
    expect(text).toContain('LegalMerge diagnostics');
    expect(text).toContain('Version: 1.2.3');
    expect(text).toContain('Browser: Test Browser/1.0');
    expect(text).toContain('Time: 2026-12-15T10:00:00.000Z');
    expect(text).toContain('Recent events:');
    expect(text).toContain('merge:finished documents=3 issues=0');
    expect(text).toContain('no file content');
    expect(text).not.toContain('undefined');
    expect(DIAGNOSTICS_FILE_NAME).toBe('legalmerge-diagnostics.txt');
  });
});
