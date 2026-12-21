// scans.md "Recognising": the pages are shared among the workers, one page each at a time; stopping ends every
// worker at once; a worker that dies fails what it was asked.
import { describe, expect, it } from 'vitest';
import type { RecognitionRequest, RecognitionResponse } from './pdf-recognition-protocol';
import { recognitionWorkers, startRecogniser } from './pdf-recognition-client';

type Listener = (event: { data: RecognitionResponse }) => void;

function fakeWorker(answer: (request: RecognitionRequest) => RecognitionResponse | null) {
  const listeners: Record<string, Listener[]> = {};
  const worker = {
    asked: [] as RecognitionRequest[],
    terminated: false,
    postMessage: (request: RecognitionRequest) => {
      worker.asked.push(request);
      const response = answer(request);
      if (response)
        queueMicrotask(() => listeners.message?.forEach((fn) => fn({ data: response })));
    },
    terminate: () => {
      worker.terminated = true;
    },
    addEventListener: (type: string, fn: Listener) => {
      (listeners[type] ??= []).push(fn);
    },
    die: () => listeners.error?.forEach((fn) => fn({} as never)),
  };
  return worker;
}

const picture = () => ({ rgba: new Uint8ClampedArray(4), width: 1, height: 1 });

describe('the recogniser', () => {
  it('loads every worker and reads pages on whichever is free', async () => {
    const workers = [0, 1].map(() =>
      fakeWorker((request) =>
        request.kind === 'load'
          ? { id: request.id, kind: 'loaded', bytes: 7, cached: true }
          : { id: request.id, kind: 'recognised', tsv: 'words' },
      ),
    );
    let at = 0;
    const recogniser = startRecogniser(2, () => workers[at++] as never);
    expect(await recogniser.load([{ code: 'eng', url: 'u' }])).toEqual({
      ok: true,
      bytes: 7,
      cached: true,
    });
    const read = await Promise.all([1, 2, 3].map(() => recogniser.recognise(picture(), 300)));
    expect(read).toEqual([1, 2, 3].map(() => ({ ok: true, tsv: 'words' })));
    expect(workers.map((worker) => worker.asked.length).sort()).toEqual([2, 3]);
  });

  it('says a failure by name, and what a stopped recogniser is asked answers stopped', async () => {
    const worker = fakeWorker((request) =>
      request.kind === 'load'
        ? { id: request.id, kind: 'failed', failure: 'load' }
        : request.width === 2
          ? { id: request.id, kind: 'failed', failure: 'memory' }
          : null,
    );
    const recogniser = startRecogniser(1, () => worker as never);
    expect(await recogniser.load([])).toEqual({ ok: false, failure: 'load' });
    expect(await recogniser.recognise({ ...picture(), width: 2 }, 300)).toEqual({
      ok: false,
      failure: 'memory',
    });
    const pending = recogniser.recognise(picture(), 300);
    const queued = recogniser.recognise(picture(), 300);
    await Promise.resolve();
    recogniser.stop();
    recogniser.stop();
    expect(await pending).toEqual({ ok: false, failure: 'stopped' });
    expect(await queued).toEqual({ ok: false, failure: 'stopped' });
    expect(worker.terminated).toBe(true);
    expect(await recogniser.load([])).toEqual({ ok: false, failure: 'stopped' });
    expect(await recogniser.recognise(picture(), 300)).toEqual({ ok: false, failure: 'stopped' });
  });

  it('fails what a dying worker was asked', async () => {
    const worker = fakeWorker(() => null);
    const recogniser = startRecogniser(1, () => worker as never);
    const pending = recogniser.recognise(picture(), 300);
    await Promise.resolve();
    worker.die();
    expect(await pending).toEqual({ ok: false, failure: 'load' });
  });

  it('gives recognition half the device’s cores, from 1 to 4', () => {
    expect([undefined, 0, 1, 2, 6, 16].map(recognitionWorkers)).toEqual([2, 2, 1, 1, 3, 4]);
  });
});
