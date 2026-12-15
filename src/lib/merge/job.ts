import type { MissingBehaviour } from '../docx/merge';
import {
  DEFAULT_FILE_NAME_PATTERN,
  mergeRows,
  type MergeOutput,
  type MergeProgress,
  type MergeRow,
} from './engine';
import {
  buildMergeReport,
  hashDataset,
  serializeMergeReport,
  sha256Hex,
  type MergeReport,
  type MergeReportPreflight,
} from './report';

export type MergeJobMeta = {
  templateFileName?: string;
  datasetFileName?: string;
  generatedAt?: string | null;
};

export type MergeJobInput = {
  template: Uint8Array;
  rows: MergeRow[];
  options?: {
    missing?: MissingBehaviour;
    fileNamePattern?: string;
    columnMap?: Record<string, string | null>;
  };
  meta?: MergeJobMeta;
  /** The check that ran before the merge. Its warnings go in the report. */
  preflight?: MergeReportPreflight;
  onProgress?: (progress: MergeProgress) => void;
  isCancelled?: () => boolean;
};

export type MergeJobResult = {
  outputs: MergeOutput[];
  report: MergeReport;
  /** The report as a file body, ready to write. */
  reportJson: string;
};

/**
 * One complete run: merge the rows, hash every result, and describe the batch.
 * The Web Worker and the in-page fallback both call this.
 */
export async function runMergeJob(input: MergeJobInput): Promise<MergeJobResult> {
  const missing = input.options?.missing ?? 'keep';
  const pattern = input.options?.fileNamePattern?.trim() || DEFAULT_FILE_NAME_PATTERN;
  const meta = input.meta ?? {};

  const templateSha256 = await sha256Hex(input.template);
  const datasetSha256 = await hashDataset(input.rows);

  const outputs = await mergeRows(
    input.template,
    input.rows,
    { missing, fileNamePattern: pattern, columnMap: input.options?.columnMap },
    { onProgress: input.onProgress, isCancelled: input.isCancelled },
  );

  const reportOutputs = [];
  for (const output of outputs) {
    reportOutputs.push({
      fileName: output.fileName,
      bytes: output.bytes.length,
      sha256: await sha256Hex(output.bytes),
      issues: output.issues,
      trace: output.trace,
    });
  }

  const report = await buildMergeReport({
    template: {
      fileName: meta.templateFileName ?? '',
      bytes: input.template.length,
      sha256: templateSha256,
    },
    dataset: {
      fileName: meta.datasetFileName ?? '',
      rowCount: input.rows.length,
      sha256: datasetSha256,
    },
    options: { missing, fileNamePattern: pattern },
    outputs: reportOutputs,
    preflight: input.preflight,
    generatedAt: meta.generatedAt ?? null,
  });

  return { outputs, report, reportJson: serializeMergeReport(report) };
}
