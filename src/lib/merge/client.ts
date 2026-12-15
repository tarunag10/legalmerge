import { AppError } from '../errors';
import { MergeCancelled, type MergeOptions, type MergeProgress, type MergeRow } from './engine';
import { runMergeJob, type MergeJobMeta, type MergeJobResult } from './job';
import type { MergeWorkerRequest, MergeWorkerResponse } from './protocol';
import type { MergeReportPreflight } from './report';

export type MergeResult = MergeJobResult;

export type MergeRun = {
  /** Resolves with the documents and their report. */
  promise: Promise<MergeResult>;
  /** Ask the worker to stop. Rejects the promise with `MergeCancelled`. */
  cancel: () => void;
};

export type MergeRunHooks = {
  onProgress?: (progress: MergeProgress) => void;
  /** How long to wait for a response to `cancel` before stopping the worker. */
  cancelGraceMs?: number;
};

const DEFAULT_CANCEL_GRACE_MS = 3000;

function createMergeWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

/**
 * Merge in a Web Worker so the page stays responsive. When a worker is not
 * available (older browsers, tests) the same job runs in the page.
 */
export function startMerge(
  template: Uint8Array,
  rows: MergeRow[],
  options: MergeOptions,
  meta: MergeJobMeta = {},
  hooks: MergeRunHooks = {},
  preflight?: MergeReportPreflight,
): MergeRun {
  const worker = createMergeWorker();
  if (!worker) return runInPage(template, rows, options, meta, hooks, preflight);

  const id = 1;
  let terminate: (() => void) | null = null;
  let rejectRun: ((reason: unknown) => void) | null = null;

  const promise = new Promise<MergeResult>((resolve, reject) => {
    rejectRun = reject;

    terminate = () => {
      stopWorker();
      worker.terminate();
      terminate = null;
    };

    const stopWorker = () => {
      worker.onmessage = null;
      worker.onerror = null;
    };

    const fail = (error: unknown) => {
      terminate?.();
      reject(error);
    };

    worker.onmessage = (event: MessageEvent<MergeWorkerResponse>) => {
      const message = event.data;

      if (message.type === 'progress') {
        hooks.onProgress?.({
          done: message.done,
          total: message.total,
          fileName: message.fileName,
        });
        return;
      }
      if (message.type === 'done') {
        terminate?.();
        resolve({
          outputs: message.outputs,
          report: message.report,
          reportJson: message.reportJson,
        });
        return;
      }
      if (message.type === 'cancelled') {
        fail(new MergeCancelled(message.done));
        return;
      }
      const code = (message.code ?? 'MERGE_FAILED') as AppError['code'];
      fail(new AppError(code, message.message, message.hint));
    };

    worker.onerror = () => {
      fail(
        new AppError(
          'MERGE_FAILED',
          'The background merge stopped.',
          'Try again. If it fails again, use fewer rows or a smaller template.',
        ),
      );
    };

    const request: MergeWorkerRequest = {
      type: 'merge',
      id,
      template,
      rows,
      options: {
        missing: options.missing ?? 'keep',
        fileNamePattern: options.fileNamePattern ?? 'Document_{{Index}}',
        columnMap: options.columnMap,
      },
      meta: {
        templateFileName: meta.templateFileName ?? '',
        datasetFileName: meta.datasetFileName ?? '',
        generatedAt: meta.generatedAt ?? null,
      },
      preflight: preflight ?? null,
    };

    worker.postMessage(request);
  });

  const cancel = () => {
    worker.postMessage({ type: 'cancel', id });

    setTimeout(() => {
      if (!terminate) return;
      terminate();
      rejectRun?.(new MergeCancelled(0));
    }, hooks.cancelGraceMs ?? DEFAULT_CANCEL_GRACE_MS);
  };

  return { promise, cancel };
}

function runInPage(
  template: Uint8Array,
  rows: MergeRow[],
  options: MergeOptions,
  meta: MergeJobMeta,
  hooks: MergeRunHooks,
  preflight?: MergeReportPreflight,
): MergeRun {
  let cancelled = false;

  const promise = runMergeJob({
    template,
    rows,
    options,
    meta,
    preflight,
    onProgress: hooks.onProgress,
    isCancelled: () => cancelled,
  });

  return {
    promise,
    cancel: () => {
      cancelled = true;
    },
  };
}
