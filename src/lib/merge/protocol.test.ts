import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDocx, docXml, para, run } from '../docx/__fixtures__/docxBuilder';
import type { MergeWorkerRequest, MergeWorkerResponse } from './protocol';

type MessageListener = (event: MessageEvent<MergeWorkerRequest>) => void;

const META = {
  templateFileName: 'letter.docx',
  datasetFileName: 'Data_1',
  generatedAt: '2026-01-01T00:00:00.000Z',
};

type Scope = {
  posted: MergeWorkerResponse[];
  send: (data: unknown) => void;
};

/** Install a fake worker global scope before the worker module registers itself. */
function installScope(): Scope {
  const posted: MergeWorkerResponse[] = [];
  let listener: MessageListener = () => {};

  vi.stubGlobal('self', {
    postMessage(message: MergeWorkerResponse) {
      posted.push(message);
    },
    addEventListener(type: string, handler: MessageListener) {
      if (type === 'message') listener = handler;
    },
  });

  return {
    posted,
    send: (data: unknown) => listener({ data } as MessageEvent<MergeWorkerRequest>),
  };
}

async function loadWorker(): Promise<void> {
  vi.resetModules();
  await import('./worker');
}

async function waitFor(
  scope: Scope,
  match: (message: MergeWorkerResponse) => boolean,
  timeoutMs = 3000,
): Promise<MergeWorkerResponse> {
  const started = Date.now();
  for (;;) {
    const found = scope.posted.find(match);
    if (found) return found;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timed out waiting for a worker response; saw ${scope.posted.length}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function mergeRequest(id: number, template: Uint8Array, rows: Record<string, string>[]) {
  const request: MergeWorkerRequest = {
    type: 'merge',
    id,
    template,
    rows,
    options: { missing: 'keep', fileNamePattern: '{{Name}}' },
    meta: META,
    preflight: null,
  };
  return request;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('worker protocol', () => {
  it('answers a merge request with a done message carrying outputs and report', async () => {
    const scope = installScope();
    await loadWorker();

    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}, case {{Case}}'))),
    });

    scope.send(mergeRequest(7, template, [{ Name: 'Ada', Case: 'A-1' }]));

    const done = await waitFor(scope, (message) => message.type === 'done');
    expect(done).toMatchObject({ type: 'done', id: 7 });
    if (done.type !== 'done') return;
    expect(done.outputs).toHaveLength(1);
    expect(done.outputs[0]?.fileName).toBe('Ada.docx');
    expect(done.report.summary.documentCount).toBe(1);
    expect(JSON.parse(done.reportJson).summary.documentCount).toBe(1);
  });

  it('reports a cancelled message when cancel arrives for an in-flight merge', async () => {
    const scope = installScope();
    await loadWorker();

    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
    });
    const rows = Array.from({ length: 200 }, (_, index) => ({ Name: `Row${index}` }));

    scope.send(mergeRequest(9, template, rows));
    scope.send({ type: 'cancel', id: 9 } satisfies MergeWorkerRequest);

    const cancelled = await waitFor(scope, (message) => message.type === 'cancelled');
    expect(cancelled).toMatchObject({ type: 'cancelled', id: 9 });
  });

  it('reports an error message with the AppError code for a corrupt template', async () => {
    const scope = installScope();
    await loadWorker();

    scope.send(mergeRequest(11, new Uint8Array([1, 2, 3, 4]), [{ Name: 'Ada' }]));

    const error = await waitFor(scope, (message) => message.type === 'error');
    expect(error).toMatchObject({ type: 'error', id: 11, code: 'DOCX_INVALID' });
    if (error.type !== 'error') return;
    expect(error.message.length).toBeGreaterThan(0);
    expect(error.hint.length).toBeGreaterThan(0);
  });

  it('ignores malformed and unknown messages', async () => {
    const scope = installScope();
    await loadWorker();

    scope.send(undefined);
    scope.send(null);
    scope.send({ type: 'unknown', id: 1 });
    scope.send({ id: 2 });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(scope.posted).toEqual([]);
  });

  it('keeps progress messages within the protocol shape', async () => {
    const scope = installScope();
    await loadWorker();

    const template = await buildDocx({
      'word/document.xml': docXml(para(run('Dear {{Name}}'))),
    });
    const rows = Array.from({ length: 30 }, (_, index) => ({ Name: `Row${index}` }));

    scope.send(mergeRequest(13, template, rows));

    const done = await waitFor(scope, (message) => message.type === 'done', 5000);
    const progress = scope.posted.filter((message) => message.type === 'progress');
    expect(progress.length).toBeGreaterThan(0);
    for (const message of progress) {
      expect(message).toMatchObject({ type: 'progress', id: 13, total: 30 });
    }
    expect(done).toMatchObject({ type: 'done', id: 13 });
  });
});
