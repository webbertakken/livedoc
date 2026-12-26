// docs/specs/035-pdf-documents/redaction-and-protection.md "Its dialog": the search runs on the bake of everything made
// here; Remove bakes again, takes the ticked rows away and replaces the stored file, reason hidden-removed; marks
// removed take this document's threads, marks flattened mark theirs; a refusal is said by what it means.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import {
  HiddenInformation,
  PdfLiveChanges,
  PdfThreads,
  type BakeResult,
  type HiddenFound,
  type HiddenRemoval,
  type HiddenRemovalRefusal,
  type HiddenRemoved,
  type PdfStoredAsking,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import {
  findHiddenInformation,
  pagesText,
  removeHiddenInformation,
  rowText,
  type PdfHiddenDeps,
} from './pdf-hidden-information';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const CLEAN = Uint8Array.from([37, 80, 68, 70, 2]);
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };
const removal = (over: Partial<HiddenRemoval> = {}): HiddenRemoval => ({
  kinds: new Set(['metadata']),
  marks: 'remove',
  keepTitle: true,
  ...over,
});

function removing(over: Partial<PdfHiddenDeps> = {}) {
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
    findHidden: vi.fn(async () => HiddenInformation.none()),
    removeHidden: vi.fn(async (): Promise<HiddenRemoved | HiddenRemovalRefusal | null> => ({
      bytes: CLEAN,
      kinds: ['metadata', 'earlierSaves'],
      flattened: ['m1'],
    })),
  };
  const deps: PdfHiddenDeps = {
    tabId: 't1',
    doc,
    storedFile: STORED,
    pages: 2,
    engine,
    isSaved: () => true,
    store: vi.fn(async () => {}),
    ask: vi.fn(async (_asking: PdfStoredAsking) => true),
    log: debugLog,
    onRefused: (heard) => {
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

describe('the dialog’s words', () => {
  const found = (counts: Partial<HiddenFound>): HiddenFound => ({
    ...HiddenInformation.none(),
    ...counts,
  });

  it('says how many were found and where, or none', () => {
    const some = found({ scripts: { count: 3, pages: [1] } });
    expect(rowText(some, 'scripts')).toBe('3 found. On page 2. Removed.');
    expect(rowText(some, 'embeddedFiles')).toBe('None found.');
  });

  it('never says none was found of pages that were not read', () => {
    const partly = found({ unread: { count: 1, pages: [4] } });
    expect(rowText(partly, 'hiddenText')).toBe('None found on the pages that could be read.');
    expect(rowText(partly, 'unread')).toMatch(/^1 found\. On page 5\. .* stays\.$/);
  });

  it('says of what is always removed only that it is', () => {
    expect(rowText(found({}), 'earlierSaves')).toMatch(/^Always removed/);
  });

  it('names the pages, and how many more', () => {
    expect(pagesText([], 0)).toBeNull();
    expect(pagesText([2], 0)).toBe('On page 2');
    expect(pagesText([1, 3, 4], 0)).toBe('On pages 1, 3 and 4');
    expect(pagesText([1, 2], 6)).toBe('On pages 1 and 2, and 6 more');
  });
});

describe('findHiddenInformation', () => {
  it('searches the bake of everything made here', async () => {
    const { deps, engine } = removing();
    expect(await findHiddenInformation(deps)).toEqual(HiddenInformation.none());
    expect(engine.findHidden).toHaveBeenCalledWith(BAKED);
  });

  it('fails where nothing was saved, the bake failed or the search could not read it', async () => {
    expect(await findHiddenInformation(removing({ isSaved: () => false }).deps)).toBeNull();
    const unbaked = removing();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await findHiddenInformation(unbaked.deps)).toBeNull();
    const unread = removing();
    unread.engine.findHidden.mockResolvedValueOnce(null as never);
    expect(await findHiddenInformation(unread.deps)).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] hidden-failed why=unread');
  });
});

describe('removeHiddenInformation', () => {
  it('makes the file rid of what was ticked the stored file, reason hidden-removed', async () => {
    const { deps, engine } = removing();
    expect(await removeHiddenInformation(deps, removal())).toBe('removed');
    expect(engine.removeHidden).toHaveBeenCalledWith(BAKED, removal());
    expect(vi.mocked(deps.ask).mock.calls[0]![0]).toMatchObject({
      reason: 'hidden-removed',
      from: STORED,
      size: CLEAN.byteLength,
      at: await PdfLiveChanges.fingerprint(deps.doc),
    });
    expect(PdfThreads.read(deps.doc)).toHaveLength(1);
  });

  it('takes this document’s threads with marks removed', async () => {
    const { deps } = removing();
    await removeHiddenInformation(deps, removal({ kinds: new Set(['marks']) }));
    expect(PdfThreads.read(deps.doc)).toEqual([]);
  });

  it('marks the threads of marks flattened, keeping them', async () => {
    const { deps } = removing();
    await removeHiddenInformation(deps, removal({ kinds: new Set(['marks']), marks: 'flatten' }));
    expect(PdfThreads.read(deps.doc).map((thread) => thread.flattened)).toEqual([true]);
  });

  it('says the document changed where the room refused for that, and fails otherwise', async () => {
    const moved = removing();
    vi.mocked(moved.deps.ask).mockImplementationOnce(async () => {
      moved.refuse('stored_file_changed');
      return false;
    });
    expect(await removeHiddenInformation(moved.deps, removal())).toBe('changed');
    const level = removing();
    vi.mocked(level.deps.ask).mockImplementationOnce(async () => {
      level.refuse('level_too_low');
      return false;
    });
    expect(await removeHiddenInformation(level.deps, removal())).toBe('failed');
    const unstored = removing({ store: vi.fn(async () => Promise.reject(new Error('down'))) });
    expect(await removeHiddenInformation(unstored.deps, removal())).toBe('failed');
  });

  it('fails where the bake or the rewrite failed, or the threads taken were never saved', async () => {
    const unbaked = removing();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await removeHiddenInformation(unbaked.deps, removal())).toBe('failed');
    const unwritten = removing();
    unwritten.engine.removeHidden.mockResolvedValueOnce(null);
    expect(await removeHiddenInformation(unwritten.deps, removal())).toBe('failed');
    const uncut = removing();
    uncut.engine.removeHidden.mockResolvedValueOnce('picture-uncut');
    expect(await removeHiddenInformation(uncut.deps, removal())).toBe('picture-uncut');
    const left = removing();
    left.engine.removeHidden.mockResolvedValueOnce('hidden-left');
    expect(await removeHiddenInformation(left.deps, removal())).toBe('hidden-left');
    let saves = 0;
    const unsaved = removing({ isSaved: () => (saves += 1) === 1 });
    expect(await removeHiddenInformation(unsaved.deps, removal())).toBe('failed');
  });
});
