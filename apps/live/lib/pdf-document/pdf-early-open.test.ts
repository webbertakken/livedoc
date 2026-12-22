// docs/specs/035-pdf-documents/performance.md "The first pages"; opening.md "While it opens": the engine starts beside
// the reads, the file is opened once, what there is to show is told as soon as it is known, and the workspace takes
// over what is under way, each part once.
import { describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PageName, PdfLiveChanges, type PageInfo, type PdfOpened } from '@livedoc/pdf-documents';
import { plainDocument } from '@livedoc/pdf-documents/testing';
import type { PdfStateRead } from '@/lib/api/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { PdfEngineClient, PdfEngineStop } from './pdf-engine-client';
import { pdfDocumentDeps } from './pdf-document-deps';
import { holdsNoChange, pdfEarlyOpen } from './pdf-early-open';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const logged = () => vi.mocked(debugLog).mock.calls.map(([line]) => line);

const KEY = 'ab'.repeat(32) as BlobKey;
const scope = { ownerId: 'ada', documentId: 'D', tabId: 't1', shareCode: null };
const PAGES: readonly PageInfo[] = [
  { name: PageName.ofObject(3), width: 612, height: 792, rotation: 0, label: null },
];
const OPENED: PdfOpened = { ok: true, pages: PAGES, document: plainDocument };
const LOCKED = { ok: false, needsPassword: true } as PdfOpened;
const REFUSED = { ok: false, refusal: 'pdf_damaged' } as PdfOpened;
const NO_CHANGE = PdfLiveChanges.merge([]);
const stateOf = (update: Uint8Array): PdfStateRead => ({
  update,
  stateVector: new Uint8Array(),
  storedFile: KEY,
});

/** A promise answered by the test. */
function answered<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function early(opens: PdfOpened = OPENED) {
  vi.mocked(debugLog).mockClear();
  const state = answered<PdfStateRead>();
  const bytes = answered<Uint8Array<ArrayBuffer>>();
  const engines: { engine: PdfEngineClient; stop: (reason: PdfEngineStop) => void }[] = [];
  const startEngine = vi.fn((onStopped: (reason: PdfEngineStop) => void) => {
    const engine = {
      open: vi.fn(async () => opens),
      heldBytes: vi.fn(async () => 0),
      terminate: vi.fn(),
      stopped: false,
    };
    const stop = (reason: PdfEngineStop) => {
      engine.stopped = true;
      onStopped(reason);
    };
    engines.push({ engine: engine as unknown as PdfEngineClient, stop });
    return engine as unknown as PdfEngineClient;
  });
  const loadState = vi.fn(() => state.promise);
  const readBlob = vi.fn(() => bytes.promise);
  const opening = pdfEarlyOpen(scope, pdfDocumentDeps({ loadState, readBlob }, startEngine));
  const toRead = () => {
    state.resolve(stateOf(NO_CHANGE));
    bytes.resolve(new Uint8Array(5));
  };
  return { opening, state, bytes, engines, startEngine, loadState, readBlob, toRead };
}

describe('a PDF opened early', () => {
  it('starts the engine before anything is read, by asking it something', () => {
    const { engines, readBlob } = early();

    expect(engines[0]?.engine.heldBytes).toHaveBeenCalledOnce();
    expect(readBlob).not.toHaveBeenCalled();
  });

  it('shows the stored file’s pages where no live change stands on it', async () => {
    const { opening, engines, toRead } = early();
    toRead();

    const shown = await opening.pages;

    expect(shown).toEqual({ shown: true, pages: PAGES, engine: engines[0]?.engine });
    expect(engines).toHaveLength(1);
  });

  it('says there is nothing to show as soon as the live changes hold one, before the file is read', async () => {
    const { opening, state } = early();
    state.resolve(stateOf(new Uint8Array([1, 1, 2, 3])));

    expect(await opening.pages).toEqual({ shown: false, why: 'changed' });
  });

  it.each([
    [LOCKED, 'locked'],
    [REFUSED, 'refused'],
  ] as const)('leaves a password and a refusal to the workspace', async (opens, why) => {
    const { opening, toRead } = early(opens);
    toRead();

    expect(await opening.pages).toEqual({ shown: false, why });
  });

  it('leaves a read that fails to the workspace, which meets the same failure', async () => {
    const { opening, state } = early();
    const failure = new Error('offline');
    state.reject(failure);

    expect(await opening.pages).toEqual({ shown: false, why: 'unread' });
    await expect(opening.deps.loadState(scope)).rejects.toBe(failure);
  });
});

describe('what the workspace takes over', () => {
  it('answers its first reads with what is under way, reading and opening nothing twice', async () => {
    const { opening, engines, loadState, readBlob, startEngine, toRead } = early();
    toRead();

    const state = await opening.deps.loadState(scope);
    const file = await opening.deps.readFile(scope, state.storedFile);
    const { engine, opened } = file.open(vi.fn());

    expect(file.bytes).toBe(5);
    expect(engine).toBe(engines[0]?.engine);
    expect(await opened).toBe(OPENED);
    expect([loadState, readBlob, startEngine].map((read) => read.mock.calls.length)).toEqual([
      1, 1, 1,
    ]);
    expect(engine.open).toHaveBeenCalledOnce();
  });

  it('reads afresh from then on', async () => {
    const { opening, loadState, readBlob, startEngine, toRead } = early();
    toRead();
    await opening.deps.loadState(scope);
    (await opening.deps.readFile(scope, KEY)).open(vi.fn());

    await opening.deps.loadState(scope);
    (await opening.deps.readFile(scope, KEY)).open(vi.fn());

    expect([loadState, readBlob, startEngine].map((read) => read.mock.calls.length)).toEqual([
      2, 2, 2,
    ]);
  });

  it('reads another file than the one it opened afresh', async () => {
    const { opening, startEngine, readBlob, toRead } = early();
    toRead();
    const other = 'cd'.repeat(32) as BlobKey;

    (await opening.deps.readFile(scope, other)).open(vi.fn());

    expect(readBlob).toHaveBeenLastCalledWith(scope, other);
    expect(startEngine).toHaveBeenCalledTimes(2);
  });

  it('tells the workspace when the engine it took stops', async () => {
    const { opening, engines, toRead } = early();
    toRead();
    const onStopped = vi.fn();
    (await opening.deps.readFile(scope, KEY)).open(onStopped);

    engines[0]?.stop('trap');

    expect(onStopped).toHaveBeenCalledExactlyOnceWith('trap');
  });

  it('opens the file afresh where the engine stopped before it was taken', async () => {
    const { opening, engines, readBlob, toRead } = early();
    toRead();
    await opening.pages;
    engines[0]?.stop('memory');

    const { engine } = (await opening.deps.readFile(scope, KEY)).open(vi.fn());

    expect(engine).toBe(engines[1]?.engine);
    expect(readBlob).toHaveBeenCalledTimes(2);
    expect(logged()).toContain('[pdf] early-open-dropped reason=stopped');
  });
});

describe('an early open nobody took', () => {
  it('ends its engine', async () => {
    const { opening, engines, toRead } = early();
    toRead();
    await opening.pages;

    opening.end();

    expect(engines[0]?.engine.terminate).toHaveBeenCalledOnce();
    expect(logged()).toContain('[pdf] early-open-dropped reason=unused');
  });

  it('never opens a file whose read ends after it', async () => {
    const { opening, engines, state, bytes } = early();
    state.resolve(stateOf(NO_CHANGE));
    opening.end();
    bytes.resolve(new Uint8Array(5));
    await opening.pages;

    expect(engines[0]?.engine.open).not.toHaveBeenCalled();
  });

  it('leaves an engine that was taken to who took it', async () => {
    const { opening, engines, toRead } = early();
    toRead();
    (await opening.deps.readFile(scope, KEY)).open(vi.fn());

    opening.end();

    expect(engines[0]?.engine.terminate).not.toHaveBeenCalled();
  });
});

describe('a stored file with no live change on it', () => {
  it('is told by the update alone, with none of the live changes’ code', () => {
    expect(holdsNoChange(NO_CHANGE)).toBe(true);
    expect(holdsNoChange(new Uint8Array([1, 1, 2, 3]))).toBe(false);
  });
});
