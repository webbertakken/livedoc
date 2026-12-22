// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Choosing what to compare": Compare opens the dialog; a PDF file
// chosen is the left side and this PDF now, its bake, the right, each in an engine of its own; a protected one asks
// its password; too different or unreadable is said in the dialog; the view opens counted; closing ends both engines.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type FileSignature,
  type PdfComparison,
} from '@livedoc/pdf-documents';
import type { TabSummary } from '@livedoc/api-schema';
import type { CombineDocumentDeps } from './pdf-combine-documents';
import { track } from '@/lib/telemetry';
import { bakeForDownload } from './download-pdf';
import { PDF_COMPARE_COPY, PDF_COMPARE_OPTIONS_KEY } from './pdf-compare';
import { writeLocalStorageValue } from '@/hooks/ui/useLocalStorageValue';
import { COMPARE } from './pdf-menus';
import type { PdfVersion } from './pdf-version';
import { usePdfCompare, type CompareEngineClient, type CompareNow } from './usePdfCompare';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./download-pdf', async (actual) => ({
  ...(await actual<typeof import('./download-pdf')>()),
  bakeForDownload: vi.fn(),
}));

const NOW = { documentName: 'Contract' } as unknown as CompareNow;
const SAME: PdfComparison = {
  ok: true,
  rows: [{ kind: 'matched', left: 0, right: 0 }],
  differences: [],
};

type FakeEngine = CompareEngineClient & {
  [
    K in 'open' | 'unlock' | 'compareTexts' | 'compareWholeTexts' | 'comparedObjects' | 'terminate'
  ]: ReturnType<typeof vi.fn>;
};

const OPENED = { ok: true, pages: [{ width: 612, height: 792 }], document: {} };

// `asks`: the bytes that ask a password when opened; none unless given.
function fakeEngine(asks: (bytes: Uint8Array) => boolean = () => false): FakeEngine {
  return {
    open: vi.fn(async (bytes: Uint8Array) =>
      asks(bytes) ? { ok: false, needsPassword: true } : OPENED,
    ),
    unlock: vi.fn(async () => ({ ok: true, pages: [{ width: 612, height: 792 }], document: {} })),
    pageText: vi.fn(async () => ({ text: 'words' })),
    compareTexts: vi.fn(async () => SAME),
    compareWholeTexts: vi.fn(async () => SAME),
    comparedObjects: vi.fn(async () => ({ pictures: [], marks: [] })),
    drawPage: vi.fn(),
    drawTile: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
  } as unknown as FakeEngine;
}

function comparing(
  now: CompareNow | null = NOW,
  more: Partial<Parameters<typeof usePdfCompare>[0]> = {},
) {
  const engines: FakeEngine[] = [];
  const startEngine = vi.fn(() => {
    const engine = fakeEngine();
    engines.push(engine);
    return engine;
  });
  const { result } = renderHook(() => usePdfCompare({ now, startEngine, ...more }));
  const open = () => act(() => result.current.actions[COMPARE]!.run());
  const choose = () =>
    act(() =>
      result.current.comparing.chooseFile([new File([new Uint8Array([1])], 'Contract v1.pdf')]),
    );
  return { result, engines, open, choose, startEngine };
}

beforeEach(() => {
  vi.clearAllMocks();
  writeLocalStorageValue(PDF_COMPARE_OPTIONS_KEY, '{}');
  vi.mocked(bakeForDownload).mockResolvedValue({
    ok: true,
    kind: 'unchanged',
    bytes: new Uint8Array([2]),
    fileName: 'Contract.pdf',
  });
});

describe('usePdfCompare', () => {
  it('offers Compare only once this PDF is open', () => {
    expect(Object.keys(comparing().result.current.actions)).toEqual([COMPARE]);
    expect(comparing(null).result.current.actions).toEqual({});
  });

  it('opens the dialog, then compares a file chosen with this PDF now, and opens the view counted', async () => {
    const { result, engines, open, choose } = comparing();
    open();
    expect(result.current.comparing.asking).toEqual({ step: 'choosing', problem: null });
    choose();
    expect(result.current.comparing.asking).toEqual({ step: 'comparing' });
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    const [left, right] = engines;
    expect(left!.open).toHaveBeenCalledWith(new Uint8Array([1]));
    expect(right!.open).toHaveBeenCalledWith(new Uint8Array([2]));
    expect(right!.compareTexts).toHaveBeenCalledWith(['words'], ['words']);
    expect(result.current.comparing.asking).toBeNull();
    expect(result.current.comparing.shown).toMatchObject({
      line: 'Contract v1.pdf with this PDF now',
      summary: PDF_COMPARE_COPY.none,
      cut: false,
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Opened', 'Compare.File');
    act(() => result.current.comparing.close());
    expect(result.current.comparing.shown).toBeNull();
    expect(left!.terminate).toHaveBeenCalled();
    expect(right!.terminate).toHaveBeenCalled();
  });

  it('asks a protected side’s password, again where it was wrong, then compares', async () => {
    const { result, engines, open, choose } = comparing();
    open();
    choose();
    vi.mocked(engines[0]!.open).mockResolvedValueOnce({ ok: false, needsPassword: true });
    await waitFor(() =>
      expect(result.current.comparing.asking).toEqual({
        step: 'password',
        side: 'left',
        name: 'Contract v1.pdf',
        wrong: false,
      }),
    );
    engines[0]!.unlock.mockResolvedValueOnce({ ok: false, needsPassword: true, wrong: true });
    act(() => result.current.comparing.unlock('nope'));
    await waitFor(() =>
      expect(result.current.comparing.asking).toMatchObject({ step: 'password', wrong: true }),
    );
    act(() => result.current.comparing.unlock('right'));
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(engines[0]!.unlock).toHaveBeenLastCalledWith('right');
  });

  it('says PDFs too different to compare, in the dialog, and compares the two read as text only', async () => {
    const { result, engines, open, choose } = comparing();
    open();
    choose();
    engines[1]!.compareTexts.mockResolvedValueOnce({ ok: false, matched: 0, pages: 1 });
    await waitFor(() =>
      expect(result.current.comparing.asking).toEqual({
        step: 'choosing',
        problem: PDF_COMPARE_COPY.tooDifferent,
        offersTextOnly: true,
      }),
    );
    expect(result.current.comparing.shown).toBeNull();
    // Both engines are kept, so the two are compared again as they were read.
    expect(engines[0]!.terminate).not.toHaveBeenCalled();
    act(() => result.current.comparing.compareTextOnly());
    expect(result.current.comparing.asking).toEqual({ step: 'comparing' });
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(engines[1]!.compareWholeTexts).toHaveBeenCalledWith(['words'], ['words']);
    expect(engines[0]!.open).toHaveBeenCalledTimes(1);
    expect(engines[1]!.comparedObjects).not.toHaveBeenCalled();
    expect(result.current.comparing.shown).toMatchObject({
      textOnly: true,
      summary: PDF_COMPARE_COPY.textOnlySummary(PDF_COMPARE_COPY.none),
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Opened', 'Compare.File');
  });

  it('compares as text only from the first where the option is ticked', async () => {
    const { result, engines, open, choose } = comparing();
    open();
    act(() =>
      result.current.comparing.setOptions({
        ignoreMarks: false,
        ignoreHeaders: false,
        textOnly: true,
      }),
    );
    expect(result.current.comparing.options.textOnly).toBe(true);
    choose();
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(engines[1]!.compareTexts).not.toHaveBeenCalled();
    expect(engines[1]!.compareWholeTexts).toHaveBeenCalled();
    expect(result.current.comparing.shown?.textOnly).toBe(true);
  });

  it('compares nothing as text only where no two were read', () => {
    const { result, engines, open } = comparing();
    open();
    act(() => result.current.comparing.compareTextOnly());
    expect(engines).toEqual([]);
    expect(result.current.comparing.asking).toEqual({ step: 'choosing', problem: null });
  });

  it('says the two unreadable where their text-only comparison stopped', async () => {
    const { result, engines, open, choose } = comparing();
    open();
    choose();
    engines[1]!.compareTexts.mockResolvedValueOnce({ ok: false, matched: 0, pages: 1 });
    await waitFor(() =>
      expect(result.current.comparing.asking).toMatchObject({ offersTextOnly: true }),
    );
    engines[1]!.compareWholeTexts.mockResolvedValueOnce(null);
    act(() => result.current.comparing.compareTextOnly());
    await waitFor(() =>
      expect(result.current.comparing.asking).toEqual({
        step: 'choosing',
        problem: PDF_COMPARE_COPY.unreadable,
      }),
    );
    expect(engines[1]!.terminate).toHaveBeenCalled();
  });

  it('says a side that cannot be read, or this PDF that cannot be baked', async () => {
    const unread = comparing();
    unread.open();
    unread.choose();
    unread.engines[0]!.open.mockResolvedValueOnce({ ok: false, refusal: 'pdf_damaged' });
    await waitFor(() =>
      expect(unread.result.current.comparing.asking).toEqual({
        step: 'choosing',
        problem: PDF_COMPARE_COPY.unreadable,
      }),
    );
    vi.mocked(bakeForDownload).mockResolvedValueOnce({ ok: false, refusal: 'unreadable' });
    const unbaked = comparing();
    unbaked.open();
    unbaked.choose();
    await waitFor(() =>
      expect(unbaked.result.current.comparing.asking).toMatchObject({
        problem: PDF_COMPARE_COPY.unreadable,
      }),
    );
  });

  it('never shows a comparison cancelled meanwhile', async () => {
    const { result, engines, open, choose } = comparing();
    open();
    let answer: (compared: PdfComparison) => void = () => {};
    choose();
    engines[1]!.compareTexts.mockReturnValueOnce(
      new Promise<PdfComparison>((resolve) => (answer = resolve)),
    );
    await waitFor(() => expect(engines[1]!.compareTexts).toHaveBeenCalled());
    act(() => result.current.comparing.cancel());
    expect(result.current.comparing.asking).toBeNull();
    await act(async () => answer(SAME));
    expect(result.current.comparing.shown).toBeNull();
    expect(engines[1]!.terminate).toHaveBeenCalled();
  });

  it('compares a signed version, its bytes as far as the signature covers, named by its signer', async () => {
    const readStored = vi.fn(async () => new Uint8Array([5, 6, 7, 8]));
    const { result, engines } = comparing(NOW, { readStored });
    const signature = {
      signedBytes: 3,
      signer: { name: 'Ada Lovelace' },
      time: 'D:20261121140200Z',
      timeStamp: null,
    } as unknown as FileSignature;
    act(() => result.current.comparing.compareSigned!(signature));
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(engines[0]!.open).toHaveBeenCalledWith(new Uint8Array([5, 6, 7]));
    expect(result.current.comparing.shown?.line).toMatch(
      /^Signed by Ada Lovelace, .+ with this PDF now$/u,
    );
    expect(track).toHaveBeenCalledWith('Pdf', 'Opened', 'Compare.Signed');
    expect(comparing(NOW).result.current.comparing.compareSigned).toBeNull();
  });

  // version-history.md "Comparing with now": the version's own live changes baked into its own stored file.
  it('compares a version as it stood with this PDF now', async () => {
    const changed = PdfLiveChanges.load();
    PdfChangeset.apply(changed, [PdfChange.turnPage(PageName.ofObject(3), null, 90)!]);
    const update = PdfLiveChanges.encode(changed);
    const bake = vi.fn(async () => ({ ok: true, bytes: new Uint8Array([8]) }));
    const { result, engines } = comparing(NOW, {
      documents: { bake } as unknown as CombineDocumentDeps,
    });
    const version = (stored: () => Promise<Uint8Array>) =>
      ({
        deps: { loadState: async () => ({ update, storedFile: 'k' }), readBlob: stored },
      }) as unknown as PdfVersion;
    act(() =>
      result.current.comparing.compareVersion(
        'Draft',
        version(async () => new Uint8Array([7])),
      ),
    );
    expect(result.current.comparing.asking).toEqual({ step: 'comparing' });
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(bake).toHaveBeenCalledWith(
      expect.objectContaining({ stored: new Uint8Array([7]) }),
      null,
    );
    expect(engines[0]!.open).toHaveBeenCalledWith(new Uint8Array([8]));
    expect(result.current.comparing.shown?.line).toBe('Draft with this PDF now');
    expect(track).toHaveBeenCalledWith('Pdf', 'Opened', 'Compare.Version');

    act(() => result.current.comparing.close());
    act(() =>
      result.current.comparing.compareVersion(
        'Draft',
        version(async () => Promise.reject(new Error('blob_missing'))),
      ),
    );
    await waitFor(() =>
      expect(result.current.comparing.asking).toEqual({
        step: 'choosing',
        problem: PDF_COMPARE_COPY.unreadable,
      }),
    );
  });

  it('lists only a document’s PDF tabs, and compares the one chosen as written', async () => {
    const empty = PdfLiveChanges.encode(PdfLiveChanges.load());
    const documents = {
      loadState: vi.fn(async () => ({ update: empty, storedFile: 'k' })),
      readBlob: vi.fn(async () => new Uint8Array([9])),
      bake: vi.fn(),
    } as unknown as CombineDocumentDeps;
    const tabs = [
      { id: 't1', name: 'Plan', kind: 'pdf' },
      { id: 't2', name: 'Board' },
    ] as unknown as TabSummary[];
    const { result, engines, open } = comparing(NOW, {
      place: { ownerId: 'o', documentId: 'here' },
      documents,
      documentTabs: async () => tabs,
    });
    open();
    expect(result.current.comparing.choosingDocument).toBe(false);
    act(() => result.current.comparing.chooseDocument(true));
    expect(result.current.comparing.choosingDocument).toBe(true);
    expect(await result.current.comparing.documents.documentTabs('d')).toEqual([tabs[0]]);
    await act(() =>
      result.current.comparing.documents.addDocument({ id: 'd', name: 'Roadmap' }, tabs[0]!, false),
    );
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(result.current.comparing.choosingDocument).toBe(false);
    expect(engines[0]!.open).toHaveBeenCalledWith(new Uint8Array([9]));
    expect(result.current.comparing.shown?.line).toBe('Roadmap with this PDF now');
    expect(track).toHaveBeenCalledWith('Pdf', 'Opened', 'Compare.Document');
    expect(comparing().result.current.comparing.choosingDocument).toBeNull();
  });

  it('bakes a protected document’s live changes once its password is given', async () => {
    const changed = PdfLiveChanges.load();
    changed.getMap('marks').set('x', 1);
    const documents = {
      loadState: vi.fn(async () => ({ update: PdfLiveChanges.encode(changed), storedFile: 'k' })),
      readBlob: vi.fn(async () => new Uint8Array([9])),
      bake: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, reason: 'password' })
        .mockResolvedValueOnce({ ok: false, reason: 'password' })
        .mockResolvedValueOnce({ ok: true, bytes: new Uint8Array([10]) }),
    } as unknown as CombineDocumentDeps;
    const tab = { id: 't1', name: '', kind: 'pdf' } as unknown as TabSummary;
    const engines: FakeEngine[] = [];
    const startEngine = () => {
      // The stored file asks its password; the bake, made with it, opens.
      const engine = fakeEngine((bytes) => bytes[0] === 9);
      engines.push(engine);
      return engine;
    };
    const { result, open } = comparing(NOW, {
      place: { ownerId: 'o', documentId: 'here' },
      documents,
      startEngine,
    });
    open();
    await act(() =>
      result.current.comparing.documents.addDocument({ id: 'd', name: 'Plan' }, tab, false),
    );
    await waitFor(() =>
      expect(result.current.comparing.asking).toMatchObject({ step: 'password', side: 'left' }),
    );
    act(() => result.current.comparing.unlock('nope'));
    await waitFor(() =>
      expect(result.current.comparing.asking).toMatchObject({ step: 'password', wrong: true }),
    );
    act(() => result.current.comparing.unlock('right'));
    await waitFor(() => expect(result.current.comparing.shown).not.toBeNull());
    expect(documents.bake).toHaveBeenLastCalledWith(expect.anything(), 'right');
    expect(engines[0]!.open).toHaveBeenLastCalledWith(new Uint8Array([10]));
  });
});
