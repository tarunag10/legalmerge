import JSZip from 'jszip';
import {
  MAX_ZIP_BYTES,
  MAX_ZIP_ENTRIES,
  declaredEntrySize,
  hasUnsafeZipName,
  isUnsafeZipPath,
  readZipEntry,
} from '../zip';
import { computeReportDigest, REPORT_FILE_NAME, sha256Hex } from './report';

export const VERIFY_MAX_ZIP_ENTRIES = MAX_ZIP_ENTRIES;
export const VERIFY_MAX_ZIP_BYTES = MAX_ZIP_BYTES;

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export type VerifyProblem = {
  code:
    | 'REPORT_INVALID'
    | 'REPORT_DIGEST'
    | 'ZIP_INVALID'
    | 'ZIP_TOO_LARGE'
    | 'FILE_MISSING'
    | 'FILE_EXTRA'
    | 'BYTES_MISMATCH'
    | 'HASH_MISMATCH';
  detail: string;
};

export type VerifyResult = {
  ok: boolean;
  /** Number of report documents found and hashed in the ZIP. */
  checked: number;
  reportDigest: 'ok' | 'mismatch';
  problems: VerifyProblem[];
};

type ReportOutput = { fileName: string; bytes: number; sha256: string };

function readReport(report: unknown, problems: VerifyProblem[]): ReportOutput[] | null {
  if (report === null || typeof report !== 'object' || Array.isArray(report)) {
    problems.push({ code: 'REPORT_INVALID', detail: 'The report is not a JSON object.' });
    return null;
  }
  const value = report as Record<string, unknown>;
  if (value.reportVersion !== 1) {
    problems.push({
      code: 'REPORT_INVALID',
      detail: 'The report version is not supported. This tool reads version 1.',
    });
    return null;
  }
  const rawOutputs = value.outputs;
  if (!Array.isArray(rawOutputs)) {
    problems.push({ code: 'REPORT_INVALID', detail: 'The report has no outputs list.' });
    return null;
  }

  const outputs: ReportOutput[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of rawOutputs.entries()) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      problems.push({
        code: 'REPORT_INVALID',
        detail: `Report output ${index + 1} is not an object.`,
      });
      return null;
    }
    const entry = raw as Record<string, unknown>;
    const fileName = entry.fileName;
    const bytes = entry.bytes;
    const sha256 = entry.sha256;
    if (
      typeof fileName !== 'string' ||
      !fileName ||
      fileName === REPORT_FILE_NAME ||
      isUnsafeZipPath(fileName) ||
      fileName.includes('/') ||
      typeof bytes !== 'number' ||
      !Number.isInteger(bytes) ||
      bytes < 0 ||
      typeof sha256 !== 'string' ||
      !SHA256_PATTERN.test(sha256)
    ) {
      problems.push({
        code: 'REPORT_INVALID',
        detail: `Report output ${index + 1} has an invalid file name, size or hash.`,
      });
      return null;
    }
    if (seen.has(fileName)) {
      problems.push({
        code: 'REPORT_INVALID',
        detail: `The report lists the file "${fileName}" more than once.`,
      });
      return null;
    }
    seen.add(fileName);
    outputs.push({ fileName, bytes, sha256 });
  }
  return outputs;
}

/** Check the report digest, then every document hash and size in the ZIP. */
export async function verifyReportAndZip(
  report: unknown,
  zipBytes: Uint8Array,
): Promise<VerifyResult> {
  const problems: VerifyProblem[] = [];
  const outputs = readReport(report, problems);

  let reportDigest: VerifyResult['reportDigest'] = 'mismatch';
  if (outputs !== null) {
    const digest = (report as { digest?: unknown }).digest;
    if (typeof digest !== 'string' || !SHA256_PATTERN.test(digest)) {
      problems.push({ code: 'REPORT_INVALID', detail: 'The report has no valid digest.' });
    } else if (digest === (await computeReportDigest(report))) {
      reportDigest = 'ok';
    } else {
      problems.push({
        code: 'REPORT_DIGEST',
        detail: 'The report digest does not match the report.',
      });
    }
  }
  if (outputs === null) return { ok: false, checked: 0, reportDigest, problems };

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch {
    problems.push({ code: 'ZIP_INVALID', detail: 'The ZIP file cannot be read.' });
    return { ok: false, checked: 0, reportDigest, problems };
  }

  const zipNames = Object.keys(zip.files);
  const files = new Map<string, Uint8Array>();
  let total = 0;
  let declaredTotal = 0;
  for (const name of zipNames) {
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;
    if (hasUnsafeZipName(name, entry)) {
      problems.push({
        code: 'ZIP_INVALID',
        detail: `The ZIP has an unsafe entry name: "${entry.unsafeOriginalName ?? name}".`,
      });
      return { ok: false, checked: 0, reportDigest, problems };
    }
    if (files.size >= VERIFY_MAX_ZIP_ENTRIES) {
      problems.push({
        code: 'ZIP_TOO_LARGE',
        detail: `The ZIP has more than ${VERIFY_MAX_ZIP_ENTRIES.toLocaleString('en-US')} files.`,
      });
      return { ok: false, checked: 0, reportDigest, problems };
    }
    const declared = declaredEntrySize(entry);
    if (declared !== null) {
      declaredTotal += declared;
      if (declaredTotal > VERIFY_MAX_ZIP_BYTES) {
        problems.push({
          code: 'ZIP_TOO_LARGE',
          detail: 'The ZIP is too large to check. Keep it under 200 MB.',
        });
        return { ok: false, checked: 0, reportDigest, problems };
      }
    }
    let data: Uint8Array | null;
    try {
      data = await readZipEntry(entry, VERIFY_MAX_ZIP_BYTES - total);
    } catch {
      problems.push({ code: 'ZIP_INVALID', detail: 'The ZIP file cannot be read.' });
      return { ok: false, checked: 0, reportDigest, problems };
    }
    if (data === null) {
      problems.push({
        code: 'ZIP_TOO_LARGE',
        detail: 'The ZIP is too large to check. Keep it under 200 MB.',
      });
      return { ok: false, checked: 0, reportDigest, problems };
    }
    total += data.length;
    files.set(name, data);
  }

  let checked = 0;
  const listed = new Set<string>();
  for (const output of outputs) {
    listed.add(output.fileName);
    const data = files.get(output.fileName);
    if (!data) {
      problems.push({
        code: 'FILE_MISSING',
        detail: `Missing from the ZIP: "${output.fileName}".`,
      });
      continue;
    }
    checked += 1;
    if (data.length !== output.bytes) {
      problems.push({
        code: 'BYTES_MISMATCH',
        detail: `Size mismatch for "${output.fileName}": the report says ${output.bytes} bytes, the file has ${data.length}.`,
      });
    }
    if ((await sha256Hex(data)) !== output.sha256) {
      problems.push({
        code: 'HASH_MISMATCH',
        detail: `Hash mismatch for "${output.fileName}".`,
      });
    }
  }

  for (const name of files.keys()) {
    if (name === REPORT_FILE_NAME || listed.has(name)) continue;
    problems.push({
      code: 'FILE_EXTRA',
      detail: `The ZIP holds a file that is not in the report: "${name}".`,
    });
  }

  return { ok: problems.length === 0, checked, reportDigest, problems };
}
