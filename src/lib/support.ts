import { buildDiagnostics } from './diagnostics';
import { APP_VERSION } from './version';

export const SUPPORT_ISSUES_URL = 'https://github.com/tarunag10/legalmerge/issues/new';
export const DIAGNOSTICS_FILE_NAME = 'legalmerge-diagnostics.txt';

export type IssueLinkInput = {
  appVersion?: string;
  userAgent?: string;
};

/** GitHub issue link with a body template pre-filled. No file content is added. */
export function buildIssueUrl(input: IssueLinkInput = {}): string {
  const body = [
    '### What happened',
    '',
    '',
    '### What you expected',
    '',
    '',
    '### Steps to reproduce',
    '1. ',
    '',
    `App version: ${input.appVersion ?? APP_VERSION}`,
    `Browser: ${input.userAgent || 'unknown'}`,
    '',
    'Do not paste the contents of your template or data file.',
  ].join('\n');
  const params = new URLSearchParams({ title: '[Bug] ', body });
  return `${SUPPORT_ISSUES_URL}?${params.toString()}`;
}

export type SupportDiagnosticsInput = {
  appVersion?: string;
  userAgent?: string;
  events?: string[];
  at?: Date | string;
};

/** The diagnostics file a user can attach to a support request. */
export function buildSupportDiagnostics(input: SupportDiagnosticsInput = {}): string {
  return buildDiagnostics({
    title: 'LegalMerge diagnostics',
    message: 'Support report. No crash.',
    userAgent: input.userAgent,
    appVersion: input.appVersion ?? APP_VERSION,
    at: input.at,
    events: input.events,
  });
}
