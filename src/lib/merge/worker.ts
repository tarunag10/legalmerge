import { AppError } from '../errors';
import { MergeCancelled } from './engine';
import { runMergeJob } from './job';
import type { MergeWorkerRequest, MergeWorkerResponse } from './protocol';

/** The parts of the worker global scope that we use. */
type WorkerScope = {
  postMessage(message: MergeWorkerResponse, transfer?: Transferable[]): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<MergeWorkerRequest>) => void,
  ): void;
};

const scope = self as unknown as WorkerScope;

/** Progress is reported at most every 25 rows, plus the last row. */
const PROGRESS_STEP = 25;

const cancelled = new Set<number>();

scope.addEventListener('message', (event) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;

  if (message.type === 'cancel') {
    cancelled.add(message.id);
    return;
  }
  if (message.type !== 'merge') return;

  const id = message.id;
  const total = message.rows.length;
  let lastReported = 0;

  void runMergeJob({
    template: message.template,
    rows: message.rows,
    options: message.options,
    meta: message.meta,
    preflight: message.preflight ?? undefined,
    onProgress: (progress) => {
      if (progress.done !== total && progress.done - lastReported < PROGRESS_STEP) return;
      lastReported = progress.done;
      scope.postMessage({
        type: 'progress',
        id,
        done: progress.done,
        total,
        fileName: progress.fileName,
      });
    },
    isCancelled: () => cancelled.has(id),
  })
    .then((result) => {
      cancelled.delete(id);
      scope.postMessage(
        {
          type: 'done',
          id,
          outputs: result.outputs,
          report: result.report,
          reportJson: result.reportJson,
        },
        result.outputs.map((output) => output.bytes.buffer as ArrayBuffer),
      );
    })
    .catch((error: unknown) => {
      cancelled.delete(id);

      if (error instanceof MergeCancelled) {
        scope.postMessage({ type: 'cancelled', id, done: error.done });
        return;
      }

      if (error instanceof AppError) {
        scope.postMessage({
          type: 'error',
          id,
          code: error.code,
          message: error.message,
          hint: error.hint,
        });
        return;
      }

      scope.postMessage({
        type: 'error',
        id,
        message: 'The merge failed in the background.',
        hint: 'Try again. If it fails again, use fewer rows or a smaller template.',
      });
    });
});
