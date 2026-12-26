// docs/specs/035-pdf-documents/redaction-and-protection.md "Applying", "What applying removes": the check says what
// applying will do; a redacted copy is a new PDF document beside this one, this one unchanged; Redact this PDF replaces
// the stored file, reason redacted, the marks that left taking their threads; hidden information removed where ticked;
// every failure said by what it means and nothing changed.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import {
  HiddenInformation,
  PdfLiveChanges,
  PdfThreads,
  type BakeResult,
  type HiddenRemoved,
  type HiddenRemovalRefusal,
  type PdfStoredAsking,
  type RedactionsApplied,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import {
  applyRedactionsAs,
  checkRedactions,
  REDACT_APPLY_COPY as COPY,
  type PdfRedactDeps,
} from './pdf-redactions-apply';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const REDACTED = Uint8Array.from([37, 80, 68, 70, 2]);
const CLEAN = Uint8Array.from([37, 80, 68, 70, 3]);
const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

function redacting(over: Partial<PdfRedactDeps> = {}) {
  const doc = PdfLiveChanges.load();
  PdfThreads.begin(doc, 'under', { id: 'c1', text: 'Why?', at: 1, author }, null);
  PdfThreads.begin(doc, 'beside', { id: 'c2', text: 'Fine', at: 2, author }, null);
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
    applyRedactions: vi.fn(async (): Promise<RedactionsApplied> => ({
      ok: true,
      bytes: REDACTED,
      applied: 14,
      pages: 6,
      widened: 2,
      names: 3,
      markIds: ['r1', 'under'],
    })),
    findHidden: vi.fn(async () => ({
      ...HiddenInformation.none(),
      metadata: { count: 1, pages: [] },
    })),
    removeHidden: vi.fn(async (): Promise<HiddenRemoved | HiddenRemovalRefusal | null> => ({
      bytes: CLEAN,
      kinds: ['metadata', 'earlierSaves'],
      flattened: [],
    })),
  };
  const deps: PdfRedactDeps = {
    tabId: 't1',
    doc,
    storedFile: STORED,
    pages: 7,
    documentName: 'Lease',
    engine,
    storeCopy: vi.fn(async () => ({ ok: true as const, documentId: 'copy-1' })),
    store: vi.fn(async () => {}),
    isSaved: () => true,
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
  it('asks how many on how many pages, and says how many remove more than was marked', () => {
    expect(COPY.question(14, 6)).toBe('Apply 14 redactions on 6 pages?');
    expect(COPY.question(1, 1)).toBe('Apply 1 redaction on 1 page?');
    expect(COPY.widened(2)).toBe('2 redactions remove more than was marked, to be safe.');
    expect(COPY.widened(1)).toBe('1 redaction removes more than was marked, to be safe.');
    expect(COPY.names(2)).toBe(
      '2 names that repeat the marked text are changed too, like bookmarks and layers.',
    );
    expect(COPY.names(1)).toBe(
      '1 name that repeats the marked text is changed too, like bookmarks and layers.',
    );
    expect(COPY.copyName('Lease')).toBe('Lease (redacted)');
  });
});

describe('checkRedactions', () => {
  it('applies every redaction to the bake of everything made here and says what it would do', async () => {
    const { deps, engine } = redacting();
    expect(await checkRedactions(deps)).toEqual({
      ok: true,
      applied: 14,
      pages: 6,
      widened: 2,
      names: 3,
    });
    expect(engine.applyRedactions).toHaveBeenCalledWith(BAKED);
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('says there are none, that they could not be applied safely, or to wait for saved changes', async () => {
    const none = redacting();
    none.engine.applyRedactions.mockResolvedValueOnce({ ok: false, why: 'none' });
    expect(await checkRedactions(none.deps)).toEqual({ ok: false, problem: COPY.none });
    const left = redacting();
    left.engine.applyRedactions.mockResolvedValueOnce({ ok: false, why: 'text-left', textLeft: 3 });
    expect(await checkRedactions(left.deps)).toEqual({ ok: false, problem: COPY.unsafe });
    expect(debugLog).toHaveBeenCalledWith('[pdf] redactions-refused why=text-left');
    for (const why of ['content-left', 'too-much'] as const) {
      const unsure = redacting();
      unsure.engine.applyRedactions.mockResolvedValueOnce({ ok: false, why });
      expect(await checkRedactions(unsure.deps)).toEqual({ ok: false, problem: COPY.unsafe });
    }
    const unsaved = redacting({ isSaved: () => false });
    expect(await checkRedactions(unsaved.deps)).toEqual({ ok: false, problem: COPY.unsaved });
    const unbaked = redacting();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await checkRedactions(unbaked.deps)).toEqual({ ok: false, problem: COPY.failed });
  });
});

describe('applyRedactionsAs', () => {
  it('makes a redacted copy beside this one, this PDF and its threads unchanged', async () => {
    const { deps } = redacting();
    expect(await applyRedactionsAs(deps, 'copy', false)).toEqual({
      outcome: 'copied',
      documentId: 'copy-1',
    });
    expect(deps.storeCopy).toHaveBeenCalledWith('Lease (redacted)', REDACTED);
    expect(deps.ask).not.toHaveBeenCalled();
    expect(PdfThreads.read(deps.doc)).toHaveLength(2);
  });

  it('redacts this PDF: the stored file replaced, reason redacted, the marks gone taking their threads', async () => {
    const { deps } = redacting();
    expect(await applyRedactionsAs(deps, 'in-place', false)).toEqual({ outcome: 'redacted' });
    expect(vi.mocked(deps.ask).mock.calls[0]![0]).toMatchObject({
      reason: 'redacted',
      from: STORED,
      size: REDACTED.byteLength,
      at: await PdfLiveChanges.fingerprint(deps.doc),
    });
    expect(PdfThreads.read(deps.doc).map((thread) => thread.mark)).toEqual(['beside']);
    expect(deps.storeCopy).not.toHaveBeenCalled();
  });

  it('also removes hidden information where ticked, the rows its dialog ticks first', async () => {
    const { deps, engine } = redacting();
    await applyRedactionsAs(deps, 'copy', true);
    expect(engine.findHidden).toHaveBeenCalledWith(REDACTED);
    expect(engine.removeHidden).toHaveBeenCalledWith(REDACTED, {
      kinds: new Set(['metadata', 'earlierSaves']),
      marks: 'remove',
      keepTitle: true,
    });
    expect(deps.storeCopy).toHaveBeenCalledWith('Lease (redacted)', CLEAN);
  });

  it('takes every thread where hidden information took every mark', async () => {
    const { deps, engine } = redacting();
    engine.removeHidden.mockResolvedValueOnce({ bytes: CLEAN, kinds: ['marks'], flattened: [] });
    await applyRedactionsAs(deps, 'in-place', true);
    expect(PdfThreads.read(deps.doc)).toEqual([]);
  });

  it('says to wait where the room refused for changes since, and fails otherwise, nothing stored', async () => {
    const moved = redacting();
    vi.mocked(moved.deps.ask).mockImplementationOnce(async () => {
      moved.refuse('live_changes_moved');
      return false;
    });
    expect(await applyRedactionsAs(moved.deps, 'in-place', false)).toEqual({
      outcome: 'refused',
      problem: COPY.unsaved,
    });
    const level = redacting();
    vi.mocked(level.deps.ask).mockImplementationOnce(async () => {
      level.refuse('level_too_low');
      return false;
    });
    expect(await applyRedactionsAs(level.deps, 'in-place', false)).toEqual({
      outcome: 'refused',
      problem: COPY.failed,
    });
  });

  it('fails where the copy is refused, the hidden removal fails, or the threads taken were never saved', async () => {
    const uncopied = redacting({
      storeCopy: vi.fn(async () => ({ ok: false as const, refusal: 'file_too_large' as const })),
    });
    expect(await applyRedactionsAs(uncopied.deps, 'copy', false)).toEqual({
      outcome: 'refused',
      problem: COPY.failed,
    });
    const unhidden = redacting();
    unhidden.engine.findHidden.mockResolvedValueOnce(null as never);
    expect(await applyRedactionsAs(unhidden.deps, 'copy', true)).toMatchObject({
      outcome: 'refused',
    });
    expect(unhidden.deps.storeCopy).not.toHaveBeenCalled();
    const uncut = redacting();
    uncut.engine.removeHidden.mockResolvedValueOnce('picture-uncut');
    expect(await applyRedactionsAs(uncut.deps, 'copy', true)).toEqual({
      outcome: 'refused',
      problem: COPY.pictureUncut,
    });
    expect(uncut.deps.storeCopy).not.toHaveBeenCalled();
    const left = redacting();
    left.engine.removeHidden.mockResolvedValueOnce('hidden-left');
    const unread = redacting();
    unread.engine.findHidden.mockResolvedValueOnce({
      ...HiddenInformation.none(),
      unread: { count: 1, pages: [0] },
    } as never);
    for (const each of [left, unread]) {
      expect(await applyRedactionsAs(each.deps, 'copy', true)).toEqual({
        outcome: 'refused',
        problem: COPY.hiddenLeft,
      });
      expect(each.deps.storeCopy).not.toHaveBeenCalled();
    }
    let saves = 0;
    const unsaved = redacting({ isSaved: () => (saves += 1) === 1 });
    expect(await applyRedactionsAs(unsaved.deps, 'in-place', false)).toEqual({
      outcome: 'refused',
      problem: COPY.unsaved,
    });
    expect(unsaved.deps.ask).not.toHaveBeenCalled();
  });
});
