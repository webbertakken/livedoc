// docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing": the file chosen is read before anything is
// replaced (a PDF the engine reads, within LiveDoc's size, without a password); LiveDoc's side is kept first as the
// bake, reason budget, where the live changes are not empty; then the file is made the stored file, reason replaced;
// a refusal is said by what it means.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { blobKeyOf, FILE_TAB_MAX_BYTES, type BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  PdfThreads,
  type BakeResult,
  type PdfFileFacts,
  type PdfStoredAsking,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import {
  holdsChanges,
  keepLiveDocSide,
  PdfReplaceFileCopy,
  readReplacement,
  storeReplacement,
  type PdfReplaceFileDeps,
} from './pdf-replace-file';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const CHOSEN = Uint8Array.from([37, 80, 68, 70, 45, 49, 46, 55, 2]);
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

function replacing(over: Partial<PdfReplaceFileDeps> = {}, facts: PdfFileFacts | null = null) {
  const doc = PdfLiveChanges.load();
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
    fileFacts: vi.fn(async (): Promise<PdfFileFacts> => facts ?? { kind: 'read', pages: 3 }),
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

const chosen = (bytes: Uint8Array, size = bytes.byteLength) => ({
  name: 'contract-v2.pdf',
  size,
  bytes: async () => bytes,
});
const FILE = { name: 'contract-v2.pdf', bytes: new Uint8Array(CHOSEN), pages: 3 };

describe('readReplacement', () => {
  it('reads a PDF the engine opens: its name, bytes and pages', async () => {
    const { engine } = replacing();
    expect(await readReplacement(chosen(CHOSEN), engine)).toEqual({ ok: true, ...FILE });
  });

  it('refuses a file that is not a PDF, or one the engine cannot read: "Choose a PDF file."', async () => {
    const { engine } = replacing({}, { kind: 'unreadable' });
    const said = { ok: false, said: PdfReplaceFileCopy.notAPdf };
    expect(await readReplacement(chosen(Uint8Array.from([1, 2, 3])), engine)).toEqual(said);
    expect(await readReplacement(chosen(CHOSEN), engine)).toEqual(said);
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-file-refused why=not-a-pdf');
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-file-refused why=unreadable');
  });

  it('refuses a file past what LiveDoc holds before reading its bytes', async () => {
    const { engine } = replacing();
    const bytes = vi.fn(async () => CHOSEN);
    const read = await readReplacement(
      { name: 'big.pdf', size: FILE_TAB_MAX_BYTES + 1, bytes },
      engine,
    );
    expect(read).toEqual({ ok: false, said: PdfReplaceFileCopy.tooLarge('big.pdf') });
    expect(bytes).not.toHaveBeenCalled();
  });

  it('refuses a file locked by a password, by its name', async () => {
    const { engine } = replacing({}, { kind: 'locked', asks: 'open' });
    expect(await readReplacement(chosen(CHOSEN), engine)).toEqual({
      ok: false,
      said: 'contract-v2.pdf is protected. Choose a PDF without a password.',
    });
  });
});

describe('holdsChanges', () => {
  it('holds changes once anything was made here, a comment thread too', () => {
    const { deps, doc } = replacing();
    expect(holdsChanges(deps)).toBe(false);
    PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Why?', at: 1, author }, null);
    expect(holdsChanges(deps)).toBe(true);
  });
});

describe('keepLiveDocSide', () => {
  it('makes the bake of everything made here the stored file, reason budget, and answers its key', async () => {
    const { deps, doc } = replacing();
    PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Why?', at: 1, author }, null);
    const at = await PdfLiveChanges.fingerprint(doc);
    const blob = await blobKeyOf(BAKED);
    expect(await keepLiveDocSide(deps)).toEqual({ outcome: 'done', value: blob });
    expect(deps.store).toHaveBeenCalledWith(blob, BAKED);
    expect(deps.ask).toHaveBeenCalledWith({
      ...{ kind: 'pdf-stored', tabId: 't1', from: STORED, blob, size: BAKED.byteLength },
      ...{ pages: 2, reason: 'budget', at },
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-file-kept tab=t1');
  });

  it('fails, asking nothing, where the changes are not saved or the bake cannot be made', async () => {
    const unsaved = replacing({ isSaved: () => false });
    expect(await keepLiveDocSide(unsaved.deps)).toEqual({ outcome: 'failed' });
    expect(unsaved.engine.bake).not.toHaveBeenCalled();
    const unbaked = replacing();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await keepLiveDocSide(unbaked.deps)).toEqual({ outcome: 'failed' });
    expect(unbaked.deps.ask).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-file-refused why=bake-reopen tab=t1');
  });
});

describe('storeReplacement', () => {
  it('asks the room to make the file the stored file, reason replaced, with its own pages', async () => {
    const { deps, doc } = replacing();
    const blob = await blobKeyOf(CHOSEN);
    expect(await storeReplacement(deps, FILE)).toEqual({ outcome: 'done', value: null });
    expect(deps.ask).toHaveBeenCalledWith({
      ...{ kind: 'pdf-stored', tabId: 't1', from: STORED, blob, size: CHOSEN.byteLength },
      ...{ pages: 3, reason: 'replaced', at: await PdfLiveChanges.fingerprint(doc) },
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-file-stored pages=3 tab=t1');
  });

  it('fails where the changes are never saved or the file cannot be stored', async () => {
    const unsaved = replacing({ isSaved: () => false });
    expect(await storeReplacement(unsaved.deps, FILE)).toEqual({ outcome: 'failed' });
    const full = replacing({ store: vi.fn(async () => Promise.reject(new Error('full'))) });
    expect(await storeReplacement(full.deps, FILE)).toEqual({ outcome: 'failed' });
    expect(full.deps.ask).not.toHaveBeenCalled();
  });

  it('says a refusal by what it means: the document changed meanwhile, or another', async () => {
    for (const [name, outcome] of [
      ['live_changes_moved', 'changed'],
      ['stored_file_changed', 'changed'],
      ['level_too_low', 'failed'],
    ] as const) {
      const { deps, refuse } = replacing();
      deps.ask = vi.fn(async () => {
        refuse(name);
        return new Promise<boolean>(() => {});
      });
      expect(await storeReplacement(deps, FILE)).toEqual({ outcome });
      expect(debugLog).toHaveBeenCalledWith(
        `[pdf] replace-file-refused why=${name} reason=replaced tab=t1`,
      );
    }
  });
});
