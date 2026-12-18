import { AppError } from '../errors';
import type { MergeIssue, MergeIssueCode, MissingBehaviour } from '../docx/merge';
import type { MergeRow, MergeTraceEntry } from './engine';
import type { DataRuleCheck } from '../rules/rules';
import { APP_VERSION } from '../version';

/** Shown in the UI footer and in every report. Comes from package.json. */
export { APP_VERSION };
/** Bump when the merge rules change, so old reports stay readable. */
export const ALGORITHM_VERSION = 2;
export const REPORT_FILE_NAME = 'merge-report.json';

export type MergeReportOutput = {
  fileName: string;
  bytes: number;
  sha256: string;
  issues: MergeIssue[];
  /** One entry for each placeholder value checked for this document. */
  trace: MergeTraceEntry[];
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
  /** One entry per declared data rule, in rule order. Absent when there are no rules. */
  rules?: DataRuleCheck[];
};

export type MergeReport = {
  reportVersion: 1;
  appVersion: string;
  algorithmVersion: number;
  /** SHA-256 of the canonical report JSON, without `digest` or `signature`. */
  digest: string;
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
    /** Sum of trace entries over all outputs. */
    valuesChecked: number;
  };
  outputs: MergeReportOutput[];
  /** Optional future signature over the digest. Never part of the digest input. */
  signature?: string;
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
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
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

/** JSON with sorted keys and no whitespace, minus `digest` and `signature` fields. */
export function canonicalJson(value: unknown): string {
  const normalize = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(normalize);
    if (item !== null && typeof item === 'object') {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(item as Record<string, unknown>).sort()) {
        if (key === 'digest' || key === 'signature') continue;
        const child = (item as Record<string, unknown>)[key];
        if (child === undefined) continue;
        out[key] = normalize(child);
      }
      return out;
    }
    return item;
  };
  return JSON.stringify(normalize(value));
}

/** SHA-256 of the canonical report JSON, so a change to any field changes the digest. */
export async function computeReportDigest(report: unknown): Promise<string> {
  return sha256Hex(new TextEncoder().encode(canonicalJson(report)));
}

/** True when the report has a `digest` that matches its other fields. */
export async function hasValidReportDigest(report: unknown): Promise<boolean> {
  if (report === null || typeof report !== 'object' || Array.isArray(report)) return false;
  const digest = (report as { digest?: unknown }).digest;
  if (typeof digest !== 'string') return false;
  return digest === (await computeReportDigest(report));
}

/** Build the report object and add its digest. No clock, no I/O. */
export async function buildMergeReport(input: MergeReportInput): Promise<MergeReport> {
  const issueCounts: Partial<Record<MergeIssueCode, number>> = {};
  const unresolved = new Set<string>();
  let documentsWithIssues = 0;
  let valuesChecked = 0;

  for (const output of input.outputs) {
    valuesChecked += output.trace.length;
    if (output.issues.length === 0) continue;
    documentsWithIssues += 1;
    for (const issue of output.issues) {
      issueCounts[issue.code] = (issueCounts[issue.code] ?? 0) + 1;
      if (issue.code === 'UNRESOLVED_PLACEHOLDER' && issue.placeholder) {
        unresolved.add(issue.placeholder);
      }
    }
  }

  const body: Omit<MergeReport, 'digest' | 'signature'> = {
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
      valuesChecked,
    },
    outputs: input.outputs,
  };
  const digest = await computeReportDigest(body);
  return { ...body, digest };
}

/** Stable file body: two-space JSON with a final newline. */
export function serializeMergeReport(report: MergeReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
