import { AppError } from '../errors';
import type { MergeIssue, MergeIssueCode, MissingBehaviour } from '../docx/merge';
import type { MergeRow } from './engine';
import { APP_VERSION } from '../version';

/** Shown in the UI footer and in every report. Comes from package.json. */
export { APP_VERSION };
/** Bump when the merge rules change, so old reports stay readable. */
export const ALGORITHM_VERSION = 1;
export const REPORT_FILE_NAME = 'merge-report.json';

export type MergeReportOutput = {
  fileName: string;
  bytes: number;
  sha256: string;
  issues: MergeIssue[];
};

export type MergeReportPreflightWarning = {
  /** Check id, for example `unmatched`. */
  id: string;
  title: string;
  detail: string;
  names?: string[];
};

/** The preflight check that ran before the merge. */
export type MergeReportPreflight = {
  status: 'ok' | 'warn' | 'block';
  warnings: MergeReportPreflightWarning[];
};

export type MergeReport = {
  reportVersion: 1;
  appVersion: string;
  algorithmVersion: number;
  /** ISO time, or null when the caller wants a comparable report. */
  generatedAt: string | null;
  template: { fileName: string; bytes: number; sha256: string };
  dataset: { fileName: string; rowCount: number; sha256: string };
  options: { missing: MissingBehaviour; fileNamePattern: string };
  /** What the check found before the merge. Warnings are kept for the record. */
  preflight: MergeReportPreflight;
  summary: {
    status: 'ok' | 'issues';
    documentCount: number;
    documentsWithIssues: number;
    unresolvedPlaceholders: string[];
    issueCounts: Partial<Record<MergeIssueCode, number>>;
  };
  outputs: MergeReportOutput[];
};

export type MergeReportInput = {
  template: MergeReport['template'];
  dataset: MergeReport['dataset'];
  options: MergeReport['options'];
  outputs: MergeReportOutput[];
  preflight?: MergeReportPreflight;
  generatedAt?: string | null;
};

/** SHA-256 as lower-case hex. Uses the browser Web Crypto API. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new AppError(
      'MERGE_FAILED',
      'This browser cannot make file hashes.',
      'Use a current version of Chrome, Edge, Firefox or Safari.',
    );
  }

  // A fresh view guarantees a plain ArrayBuffer, which Web Crypto expects.
  const digest = await subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Hash the data that was merged, not the file it came from. Column order does
 * not change the hash, so a re-saved spreadsheet still matches.
 */
export async function hashDataset(rows: MergeRow[]): Promise<string> {
  const canonical = rows.map((row) =>
    Object.keys(row)
      .sort()
      .map((key) => [key, row[key] ?? '']),
  );
  return sha256Hex(new TextEncoder().encode(JSON.stringify(canonical)));
}

/** Build the report object. Pure: no clock, no I/O. */
export function buildMergeReport(input: MergeReportInput): MergeReport {
  const issueCounts: Partial<Record<MergeIssueCode, number>> = {};
  const unresolved = new Set<string>();
  let documentsWithIssues = 0;

  for (const output of input.outputs) {
    if (output.issues.length === 0) continue;
    documentsWithIssues += 1;
    for (const issue of output.issues) {
      issueCounts[issue.code] = (issueCounts[issue.code] ?? 0) + 1;
      if (issue.code === 'UNRESOLVED_PLACEHOLDER' && issue.placeholder) {
        unresolved.add(issue.placeholder);
      }
    }
  }

  return {
    reportVersion: 1,
    appVersion: APP_VERSION,
    algorithmVersion: ALGORITHM_VERSION,
    generatedAt: input.generatedAt ?? null,
    template: input.template,
    dataset: input.dataset,
    options: input.options,
    preflight: input.preflight ?? { status: 'ok', warnings: [] },
    summary: {
      status: documentsWithIssues === 0 ? 'ok' : 'issues',
      documentCount: input.outputs.length,
      documentsWithIssues,
      unresolvedPlaceholders: [...unresolved].sort((a, b) => a.localeCompare(b)),
      issueCounts,
    },
    outputs: input.outputs,
  };
}

/** Stable file body: two-space JSON with a final newline. */
export function serializeMergeReport(report: MergeReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
