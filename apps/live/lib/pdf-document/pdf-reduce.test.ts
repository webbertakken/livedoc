// docs/specs/035-pdf-documents/document-tools.md "Reducing's dialog": Reduce saves first, rewrites the bake by the preset and
// replaces nothing; a rewrite of at least the stored file's bytes is no smaller; Keep asks the room to store it on the
// live changes the bake held, reason reduced; a refusal is said by what it means.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  PdfThreads,
  REDUCE_PRESET_SETTINGS,
  type BakeResult,
  type PdfStoredAsking,
  type Reduced,
} from '@livedoc/pdf-documents';
import { keepReduced, reducedText, reduceStoredFile, type PdfReduceDeps } from './pdf-reduce';
import { debugLog } from '@/lib/debug-log';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const LIGHT = REDUCE_PRESET_SETTINGS.light;
const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const SMALL = Uint8Array.from([37, 80, 68]);
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

function reducing(over: Partial<PdfReduceDeps> = {}, reduced: Reduced | null = null) {
  const doc = PdfLiveChanges.load();
  PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Why?', at: 1, author }, null);
  let listener: ((refusal: PdfReplacementRefusalName) => void) | null = null;
  const engine = {
    bake: vi.fn(async (): Promise<BakeResult> => ({
      ok: true,
      bytes: BAKED,
      kind: 'addition',
      anchorsLost: 0,
      fieldsLost: 0,
      boxFaces: [],
    })),
    reduceSize: vi.fn(
      async (): Promise<Reduced | null> =>
        reduced ?? {
          bytes: SMALL,
          duplicates: 2,
          pictures: 0,
          thumbnails: 0,
          private: 0,
          destinations: 0,
          fonts: 0,
          unembedded: 0,
          removed: [],
        },
    ),
  };
  const deps = {
    tabId: 't1',
    doc,
    storedFile: STORED,
    storedBytes: 4,
    pages: 2,
    engine,
    isSaved: () => true,
    store: vi.fn(async () => {}),
    ask: vi.fn(async (_asking: PdfStoredAsking) => true),
    log: debugLog,
    onRefused: (heard: (refusal: PdfReplacementRefusalName) => void) => {
      listener = heard;
      return () => {
        listener = null;
      };
    },
    saveWaitMs: 50,
    saveStepMs: 5,
    ...over,
  };
  return { doc, deps, engine, refuse: (name: PdfReplacementRefusalName) => listener?.(name) };
}

const smaller = async (deps: PdfReduceDeps) => {
  const attempt = await reduceStoredFile(deps, LIGHT);
  if (attempt.outcome !== 'smaller') throw new Error(attempt.outcome);
  return attempt;
};

describe('reduceStoredFile', () => {
  it('rewrites the bake by the preset, the stored file’s size before and the rewrite’s after, storing nothing', async () => {
    const { deps, engine } = reducing();
    const attempt = await smaller(deps);
    expect(engine.reduceSize).toHaveBeenCalledWith(BAKED, LIGHT);
    expect(attempt).toMatchObject({ preset: 'light', before: 4, after: 3, bytes: SMALL });
    expect(attempt.at).toBe(await PdfLiveChanges.fingerprint(deps.doc));
    expect(deps.store).not.toHaveBeenCalled();
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('says a rewrite of at least the stored file’s bytes is no smaller', async () => {
    const { deps } = reducing({ storedBytes: 3 });
    expect(await reduceStoredFile(deps, LIGHT)).toEqual({
      outcome: 'not-smaller',
      before: 3,
      after: 3,
    });
  });

  it('waits for what was made here to be saved, and gives up past the wait', async () => {
    let saved = false;
    const waiting = reducing({ isSaved: () => saved });
    setTimeout(() => (saved = true), 15);
    expect((await reduceStoredFile(waiting.deps, LIGHT)).outcome).toBe('smaller');
    const never = reducing({ isSaved: () => false });
    expect(await reduceStoredFile(never.deps, LIGHT)).toEqual({ outcome: 'failed' });
    expect(never.engine.bake).not.toHaveBeenCalled();
  });

  it('fails where the bake or the rewrite cannot be made', async () => {
    const unbaked = reducing();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await reduceStoredFile(unbaked.deps, LIGHT)).toEqual({ outcome: 'failed' });
    const unwritten = reducing();
    unwritten.engine.reduceSize.mockResolvedValueOnce(null);
    expect(await reduceStoredFile(unwritten.deps, LIGHT)).toEqual({ outcome: 'failed' });
    expect(debugLog).toHaveBeenCalledWith('[pdf] reduce-failed', 'engine');
  });
});

describe('keepReduced', () => {
  it('asks the room to make the rewrite the stored file, reason reduced, on the changes the bake held', async () => {
    const { deps } = reducing();
    const attempt = await smaller(deps);
    expect(await keepReduced(deps, attempt)).toBe('kept');
    const blob = await blobKeyOf(SMALL);
    expect(deps.store).toHaveBeenCalledWith(blob, SMALL);
    expect(deps.ask).toHaveBeenCalledWith({
      kind: 'pdf-stored',
      tabId: 't1',
      from: STORED,
      blob,
      size: SMALL.byteLength,
      pages: 2,
      reason: 'reduced',
      at: attempt.at,
    });
  });

  it('fails where the rewrite cannot be stored, asking nothing', async () => {
    const { deps } = reducing({ store: vi.fn(async () => Promise.reject(new Error('full'))) });
    expect(await keepReduced(deps, await smaller(deps))).toBe('failed');
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('says a refusal as soon as it is heard: a document changed meanwhile, or another', async () => {
    for (const [name, outcome] of [
      ['live_changes_moved', 'changed'],
      ['stored_file_changed', 'changed'],
      ['blob_missing', 'failed'],
    ] as const) {
      const { deps, refuse } = reducing();
      const attempt = await smaller(deps);
      deps.ask = vi.fn(async () => {
        refuse(name);
        return new Promise<boolean>(() => {});
      });
      expect(await keepReduced(deps, attempt)).toBe(outcome);
    }
  });
});

describe('reducedText', () => {
  it('gives both sizes as the title row’s pill does', () => {
    expect(reducedText(4_200_000, 1_100_000)).toBe('4.2 MB becomes 1.1 MB.');
    expect(reducedText(1_200_000, 640_000)).toBe('1.2 MB becomes 640 kB.');
  });
});
