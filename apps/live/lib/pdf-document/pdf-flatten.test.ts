// docs/specs/035-pdf-documents/document-tools.md "Flattening": Tools > Flatten saves first, flattens the bake, marks
// the flattened marks' threads, and asks the room to make the flattened file the stored file; nothing to flatten
// replaces nothing, and a refusal is said by what it means.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  COMMENTS_LEFT,
  type CommentsLeft,
  PdfLiveChanges,
  PdfThreads,
  type BakeResult,
  type Flattened,
  type PdfStoredAsking,
} from '@livedoc/pdf-documents';
import { flattenStoredFile, PDF_FLATTEN_ORIGIN, type PdfFlattenDeps } from './pdf-flatten';
import { debugLog } from '@/lib/debug-log';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const FLAT = Uint8Array.from([37, 80, 68, 70, 2]);
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

function flattening(
  over: Partial<PdfFlattenDeps> = {},
  flattened: Flattened | CommentsLeft | null = null,
) {
  const doc = PdfLiveChanges.load();
  PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Why?', at: 1, author }, null);
  PdfThreads.begin(doc, 'm2', { id: 'c2', text: 'Here', at: 2, author }, null);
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
    flatten: vi.fn(
      async (): Promise<Flattened | CommentsLeft | null> =>
        flattened ?? { bytes: FLAT, marks: 1, fields: 2, markIds: ['m1'] },
    ),
  };
  const deps = {
    tabId: 't1',
    doc,
    storedFile: STORED,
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

describe('flattenStoredFile', () => {
  // files-print-and-sync.md "Taken out of the file"
  it('replaces nothing where the flattened file still said a comment', async () => {
    const { deps } = flattening({}, COMMENTS_LEFT);
    expect(await flattenStoredFile(deps, 'both')).toBe('comments-left');
    expect(deps.store).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] flatten-failed', 'comments-left');
  });

  it('flattens the bake, marks the flattened marks’ threads, and asks the room to store it', async () => {
    const { doc, deps, engine } = flattening();
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    expect(await flattenStoredFile(deps, 'both', { pages: [0], onlyPrinting: true })).toBe(
      'flattened',
    );
    expect(engine.flatten).toHaveBeenCalledWith(BAKED, 'both', {
      pages: [0],
      onlyPrinting: true,
    });
    expect(PdfThreads.read(doc).map((thread) => [thread.mark, thread.flattened])).toEqual([
      ['m1', true],
      ['m2', undefined],
    ]);
    expect(origins).toEqual([PDF_FLATTEN_ORIGIN]);
    const blob = await blobKeyOf(FLAT);
    expect(deps.store).toHaveBeenCalledWith(blob, FLAT);
    expect(deps.ask).toHaveBeenCalledWith({
      kind: 'pdf-stored',
      tabId: 't1',
      from: STORED,
      blob,
      size: FLAT.byteLength,
      pages: 2,
      reason: 'flattened',
      at: await PdfLiveChanges.fingerprint(doc),
    });
  });

  it('waits for what was made here to be saved, and gives up past the wait', async () => {
    let saved = false;
    const waiting = flattening({ isSaved: () => saved });
    setTimeout(() => (saved = true), 15);
    expect(await flattenStoredFile(waiting.deps, 'marks')).toBe('flattened');
    const never = flattening({ isSaved: () => false });
    expect(await flattenStoredFile(never.deps, 'marks')).toBe('failed');
    expect(never.engine.bake).not.toHaveBeenCalled();
  });

  it('replaces nothing where there is nothing to flatten', async () => {
    const { doc, deps } = flattening({}, { bytes: FLAT, marks: 0, fields: 0, markIds: [] });
    expect(await flattenStoredFile(deps, 'fields', { pages: [1] })).toBe('nothing');
    expect(deps.store).not.toHaveBeenCalled();
    expect(PdfThreads.read(doc).some((thread) => thread.flattened)).toBe(false);
  });

  it('fails, asking nothing, where the bake or the flattening cannot be made, or the file stored', async () => {
    const unbaked = flattening();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await flattenStoredFile(unbaked.deps, 'both')).toBe('failed');
    const unflattened = flattening();
    unflattened.engine.flatten.mockResolvedValueOnce(null);
    expect(await flattenStoredFile(unflattened.deps, 'both')).toBe('failed');
    const unstored = flattening({ store: vi.fn(async () => Promise.reject(new Error('full'))) });
    expect(await flattenStoredFile(unstored.deps, 'both')).toBe('failed');
    for (const { deps } of [unbaked, unflattened, unstored])
      expect(deps.ask).not.toHaveBeenCalled();
  });

  it('says a refusal as soon as it is heard: a document changed meanwhile, or another', async () => {
    for (const [name, outcome] of [
      ['live_changes_moved', 'changed'],
      ['stored_file_changed', 'changed'],
      ['blob_missing', 'failed'],
    ] as const) {
      const { deps, refuse } = flattening();
      deps.ask = vi.fn(async () => {
        refuse(name);
        return new Promise<boolean>(() => {});
      });
      expect(await flattenStoredFile(deps, 'both')).toBe(outcome);
    }
  });
});
