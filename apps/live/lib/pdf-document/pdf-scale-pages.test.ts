// docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content"; document-tools.md "Shrinking the page to
// make room": everything made here is saved and baked, the pages scaled in the bake, a set written over them, and the
// room asked to store it; what stops it is told by what it means.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import {
  HeaderFooter,
  PageName,
  PageScale,
  PdfLiveChanges,
  type BakeResult,
  type HeaderFooterSet,
  type PageBoxesRead,
  type PdfStoredAsking,
} from '@livedoc/pdf-documents';
import { addShrinking, pagesToFit, scaleStoredPages, type PdfScaleDeps } from './pdf-scale-pages';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const BAKED = Uint8Array.from([1]);
const SCALED = Uint8Array.from([2]);
const A4: PageBoxesRead = {
  media: [0, 0, 595, 842],
  crop: [0, 0, 595, 842],
  trim: null,
  bleed: null,
  art: null,
};
const PAGES = [3, 5, 8].map((n) => ({
  name: PageName.ofObject(n),
  rotation: 0 as const,
  width: 595,
  height: 842,
  label: null,
}));

function scaling(over: Partial<PdfScaleDeps> = {}) {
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
    scalePages: vi.fn(async () => ({ bytes: SCALED, marks: 0, patterns: 0, places: 0 })),
    pageBoxes: vi.fn(async (indexes: readonly number[]) => indexes.map(() => A4)),
  };
  const deps = {
    tabId: 't1',
    doc: PdfLiveChanges.load(),
    storedFile: 'a'.repeat(64) as BlobKey,
    pages: 3,
    engine,
    isSaved: () => true,
    store: vi.fn(async () => {}),
    ask: vi.fn(async (_asking: PdfStoredAsking) => true),
    log: vi.fn(),
    onRefused: (heard: (refusal: PdfReplacementRefusalName) => void) => {
      listener = heard;
      return () => {};
    },
    saveWaitMs: 20,
    saveStepMs: 5,
    ...over,
  };
  return { deps, engine, refuse: (name: PdfReplacementRefusalName) => listener?.(name) };
}

const HALF = [{ page: 0, to: PageScale.fit(A4.crop, [297.5, 421], 0)! }];

describe('scaleStoredPages', () => {
  it('scales the bake of everything made here, and asks for it to be stored as scaled', async () => {
    const { deps, engine } = scaling();
    expect(await scaleStoredPages(deps, HALF)).toBe('scaled');
    expect(engine.scalePages).toHaveBeenCalledWith(BAKED, HALF, undefined);
    expect(vi.mocked(deps.ask).mock.lastCall![0]).toMatchObject({
      reason: 'scaled',
      size: SCALED.byteLength,
      pages: 3,
      at: await PdfLiveChanges.fingerprint(deps.doc),
    });
  });

  it('asks nothing where it is not saved, baked or scaled', async () => {
    const unsaved = scaling({ isSaved: () => false });
    const unbaked = scaling();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    const unscaled = scaling();
    unscaled.engine.scalePages.mockResolvedValueOnce(null as never);
    for (const { deps } of [unsaved, unbaked, unscaled]) {
      expect(await scaleStoredPages(deps, HALF)).toBe('failed');
      expect(deps.ask).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['live_changes_moved', 'changed'],
    ['stored_file_changed', 'changed'],
    ['blob_missing', 'failed'],
  ] as const)('tells the room refusing for %s as %s', async (name, outcome) => {
    const { deps, refuse } = scaling();
    deps.ask = vi.fn(async () => {
      refuse(name);
      return new Promise<boolean>(() => {});
    });
    expect(await scaleStoredPages(deps, HALF)).toBe(outcome);
  });

  it('fails where the file cannot be stored', async () => {
    const { deps } = scaling({ store: vi.fn(async () => Promise.reject(new Error('full'))) });
    expect(await scaleStoredPages(deps, HALF)).toBe('failed');
  });
});

describe('pagesToFit', () => {
  it('leaves out the pages that would come out as they are, and those with no boxes', () => {
    const wide: PageBoxesRead = { ...A4, crop: [0, 0, 842, 1190] };
    const scaled = pagesToFit(PAGES, [0, 1, 2], [A4, wide, null], [595, 842]);
    expect(scaled.map(({ page }) => page)).toEqual([1]);
  });
});

describe('addShrinking', () => {
  const set: HeaderFooterSet = {
    ...HeaderFooter.defaults('Arimo'),
    boxes: { headerLeft: 'Report' },
    pages: { from: 2 },
    date: '2026-12-22',
    name: 'Report',
    title: '',
    added: 1,
  };

  it('shrinks the pages the set stands on, and hands the set to be written over them', async () => {
    const { deps, engine } = scaling();
    expect(await addShrinking(deps, PAGES, { id: 's1', set })).toBe('written');
    const [, scaled, changes] = engine.scalePages.mock.lastCall! as unknown as [
      Uint8Array,
      typeof HALF,
      Uint8Array,
    ];
    expect(scaled.map(({ page }) => page)).toEqual([1, 2]);
    expect(scaled[0]!.to.box).toBeNull();
    expect(scaled[0]!.to.scale).toBeLessThan(1);
    expect(PdfLiveChanges.headerFooters(PdfLiveChanges.load([changes]))).toEqual(
      new Map([['s1', set]]),
    );
    // Nothing is a live change here: the set is in the file.
    expect(PdfLiveChanges.isEmpty(deps.doc)).toBe(true);
  });

  it('is none where the set draws on no page, and says the first page it leaves too little of', async () => {
    const { deps } = scaling();
    expect(await addShrinking(deps, PAGES, { id: 's1', set: { ...set, pages: { from: 9 } } })).toBe(
      'none',
    );
    const tall: HeaderFooterSet = {
      ...set,
      margins: [360, 360, 72, 72],
      boxes: { ...set.boxes, footerLeft: 'x' },
    };
    expect(await addShrinking(deps, PAGES, { id: 's1', set: tall })).toEqual({
      problem: 'The header and footer leave too little of page 2.',
    });
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('says what stopped the pages being written', async () => {
    const { deps, engine } = scaling();
    engine.scalePages.mockResolvedValueOnce(null as never);
    expect(await addShrinking(deps, PAGES, { id: 's1', set })).toEqual({
      problem: "This PDF couldn't be written. Your changes are safe.",
    });
  });
});
