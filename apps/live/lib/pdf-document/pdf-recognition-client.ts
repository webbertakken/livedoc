// Recognition's workers on the page's side (docs/specs/035-pdf-documents/scans.md "Recognising"): a few workers, each
// loading the engine and the languages asked for, each reading one page at a time. Stopping ends every worker at once,
// so a page being read is let go; what is asked of a stopped recogniser answers `stopped`.
import { PDF_OCR_WORKERS } from '@livedoc/pdf-documents';
import type {
  RecognitionFailure,
  RecognitionRequest,
  RecognitionResponse,
} from './pdf-recognition-protocol';

/** Why recognising failed, or that it was stopped first. */
export type RecognitionOutcome<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly failure: RecognitionFailure | 'stopped' };

/** A page's pixels, as the engine draws them. */
export type RecognitionPicture = {
  readonly rgba: Uint8ClampedArray<ArrayBuffer>;
  readonly width: number;
  readonly height: number;
};

export type Recogniser = {
  /** How many pages it reads at once. */
  readonly size: number;
  /** Loads the engine and the languages' data into every worker. */
  load(
    languages: readonly { readonly code: string; readonly url: string }[],
  ): Promise<RecognitionOutcome<{ readonly bytes: number; readonly cached: boolean }>>;
  /** Reads one page, drawn at `dpi`, on the first worker free; the pixels are handed over. */
  recognise(
    picture: RecognitionPicture,
    dpi: number,
  ): Promise<RecognitionOutcome<{ readonly tsv: string }>>;
  stop(): void;
};

type WorkerLike = Pick<Worker, 'postMessage' | 'terminate' | 'addEventListener'>;

/** How many workers this device gives recognition: half its cores, at most 4, at least 1. */
export function recognitionWorkers(cores: number | undefined): number {
  if (!cores || !Number.isFinite(cores)) return PDF_OCR_WORKERS;
  return Math.min(4, Math.max(1, Math.floor(cores / 2)));
}

const startWorker = (): WorkerLike =>
  new Worker(new URL('./pdf-recognition.worker.ts', import.meta.url), { type: 'module' });

export function startRecogniser(size: number, start: () => WorkerLike = startWorker): Recogniser {
  const workers = Array.from({ length: size }, start);
  const waiting = new Map<number, (response: RecognitionResponse | null) => void>();
  const free: WorkerLike[] = [...workers];
  const queue: ((worker: WorkerLike | null) => void)[] = [];
  let next = 0;
  let stopped = false;

  for (const worker of workers) {
    worker.addEventListener('message', ({ data }: MessageEvent<RecognitionResponse>) => {
      const answer = waiting.get(data.id);
      waiting.delete(data.id);
      answer?.(data);
    });
    // A worker that dies (out of memory, a script that would not load) fails whatever it was asked.
    worker.addEventListener('error', () => {
      for (const [id, answer] of waiting) {
        waiting.delete(id);
        answer({ id, kind: 'failed', failure: 'load' });
      }
    });
  }

  const ask = (worker: WorkerLike, request: RecognitionRequest, transfer: Transferable[] = []) =>
    new Promise<RecognitionResponse | null>((resolve) => {
      if (stopped) return resolve(null);
      waiting.set(request.id, resolve);
      worker.postMessage(request, transfer);
    });

  const freeWorker = (): Promise<WorkerLike | null> =>
    stopped
      ? Promise.resolve(null)
      : free.length > 0
        ? Promise.resolve(free.pop()!)
        : new Promise((resolve) => queue.push(resolve));

  const release = (worker: WorkerLike) => {
    const waiter = queue.shift();
    if (waiter) waiter(worker);
    else free.push(worker);
  };

  return {
    size,
    load: async (languages) => {
      const answers = await Promise.all(
        workers.map((worker) => ask(worker, { kind: 'load', id: (next += 1), languages })),
      );
      if (answers.some((answer) => answer === null)) return { ok: false, failure: 'stopped' };
      const failed = answers.find((answer) => answer!.kind === 'failed');
      if (failed?.kind === 'failed') return { ok: false, failure: failed.failure };
      const loaded = answers.flatMap((answer) => (answer?.kind === 'loaded' ? [answer] : []));
      return {
        ok: true,
        bytes: loaded[0]?.bytes ?? 0,
        cached: loaded.every((answer) => answer.cached),
      };
    },
    recognise: async ({ rgba, width, height }, dpi) => {
      const worker = await freeWorker();
      if (!worker) return { ok: false, failure: 'stopped' };
      const answer = await ask(
        worker,
        { kind: 'recognise', id: (next += 1), rgba, width, height, dpi },
        [rgba.buffer],
      );
      release(worker);
      if (!answer) return { ok: false, failure: 'stopped' };
      if (answer.kind === 'recognised') return { ok: true, tsv: answer.tsv };
      return { ok: false, failure: answer.kind === 'failed' ? answer.failure : 'page' };
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      for (const worker of workers) worker.terminate();
      for (const [id, answer] of waiting) {
        waiting.delete(id);
        answer(null);
      }
      for (const waiter of queue.splice(0)) waiter(null);
    },
  };
}
