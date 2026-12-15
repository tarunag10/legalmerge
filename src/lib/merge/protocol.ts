import type { MergeIssue, MissingBehaviour } from '../docx/merge';
import type { MergeOutput, MergeRow, MergeProgress } from './engine';
import type { MergeReport, MergeReportPreflight } from './report';

/** Messages from the page to the worker. */
export type MergeWorkerRequest =
  | {
      type: 'merge';
      id: number;
      template: Uint8Array;
      rows: MergeRow[];
      options: {
        missing: MissingBehaviour;
        fileNamePattern: string;
        columnMap?: Record<string, string | null>;
      };
      meta: { templateFileName: string; datasetFileName: string; generatedAt: string | null };
      preflight?: MergeReportPreflight | null;
    }
  | { type: 'cancel'; id: number };

export type MergeWorkerOutput = MergeOutput & { issues: MergeIssue[] };

/** Messages from the worker to the page. */
export type MergeWorkerResponse =
  | ({ type: 'progress' } & MergeProgress & { id: number })
  | {
      type: 'done';
      id: number;
      outputs: MergeWorkerOutput[];
      report: MergeReport;
      reportJson: string;
    }
  | { type: 'cancelled'; id: number; done: number }
  | { type: 'error'; id: number; code?: string; message: string; hint: string };
