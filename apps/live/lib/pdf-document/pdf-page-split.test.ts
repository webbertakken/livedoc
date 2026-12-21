import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName, PDF_SPLIT_MAX_PARTS, type OutlineItem } from '@livedoc/pdf-documents';
import {
  pdfSplitBookmarks,
  pdfSplitBySize,
  pdfSplitMostBytes,
  pdfSplitNamed,
  pdfSplitParts,
  PdfPageSplitsCopy,
  splitPdfPages,
} from './pdf-page-split';
import type { PdfPagesDeps } from './pdf-pages-documents';

// docs/specs/035-pdf-documents/organising-pages.md "Splitting"; "Errors".

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const PAGES = [3, 5, 8, 9, 12].map((at) => ({ name: PageName.ofObject(at) }));
const place = (page: number) => ({
  kind: 'place' as const,
  page: PAGES[page]!.name,
  x: null,
  y: null,
});
const item = (title: string, depth: number, page: number | null): OutlineItem => ({
  title,
  depth,
  target: page === null ? null : place(page),
});

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('pdfSplitBookmarks', () => {
  it('takes the top-level bookmarks leading to a page here, in page order, the first of a page', () => {
    const items = [
      item('Two', 0, 3),
      item('Inside', 1, 4),
      item('One', 0, 1),
      item('Also one', 0, 1),
      item('Nowhere', 0, null),
      { title: 'Site', depth: 0, target: { kind: 'address' as const, address: 'https://a' } },
      { title: 'Gone', depth: 0, target: { ...place(0), page: PageName.ofObject(99) } },
    ];
    expect(pdfSplitBookmarks(items, PAGES)).toEqual([
      { page: 1, title: 'One' },
      { page: 3, title: 'Two' },
    ]);
  });
});

describe('pdfSplitParts', () => {
  it('makes a document of each n pages, the last of what is left', () => {
    expect(pdfSplitParts({ by: 'pages', typed: '2' }, 5, [])).toEqual({
      ok: true,
      parts: [[0, 1], [2, 3], [4]],
    });
    expect(pdfSplitParts({ by: 'pages', typed: ' 5 ' }, 5, [])).toEqual({
      ok: true,
      parts: [[0, 1, 2, 3, 4]],
    });
  });

  it('refuses pages a document that is no whole number from 1', () => {
    for (const typed of ['0', '', '1.5', '-2', 'two'])
      expect(pdfSplitParts({ by: 'pages', typed }, 5, [])).toEqual({
        ok: false,
        problem: 'Pages a document is a whole number, 1 or more.',
        reason: 'not-a-number',
      });
  });

  it('makes one of each top-level bookmark, the pages before the first joining it', () => {
    const bookmarks = [
      { page: 1, title: 'One' },
      { page: 3, title: 'Two' },
    ];
    expect(pdfSplitParts({ by: 'bookmarks', typed: '' }, 5, bookmarks)).toEqual({
      ok: true,
      parts: [
        [0, 1, 2],
        [3, 4],
      ],
    });
  });

  it('ends a document after each page named, the last page ending one anyway', () => {
    expect(pdfSplitParts({ by: 'after', typed: '1, 3' }, 5, [])).toEqual({
      ok: true,
      parts: [[0], [1, 2], [3, 4]],
    });
    expect(pdfSplitParts({ by: 'after', typed: '5' }, 5, [])).toEqual({
      ok: true,
      parts: [[0, 1, 2, 3, 4]],
    });
    expect(pdfSplitParts({ by: 'after', typed: '9' }, 5, [])).toEqual({
      ok: false,
      problem: 'Pages like 1-3, 8, from 1 to 5.',
      reason: 'not-a-range',
    });
  });
});

describe('pdfSplitMostBytes', () => {
  it('reads Most MB a document, to a tenth, within what LiveDoc holds', () => {
    expect(pdfSplitMostBytes('10')).toBe(10_000_000);
    expect(pdfSplitMostBytes(' 0,5 ')).toBe(500_000);
    expect(pdfSplitMostBytes('0.1')).toBe(100_000);
    expect(pdfSplitMostBytes('100')).toBe(100_000_000);
    for (const typed of ['0', '0.05', '100.1', '1.25', '', 'ten'])
      expect(pdfSplitMostBytes(typed)).toBeNull();
  });

  it('refuses a size that is none, the parts known only once weighed', () => {
    expect(pdfSplitParts({ by: 'size', typed: 'x' }, 5, [])).toEqual({
      ok: false,
      problem: 'Most MB a document is a number from 0.1 to 100.',
      reason: 'not-a-size',
    });
    expect(pdfSplitParts({ by: 'size', typed: '2' }, 5, [])).toEqual({ ok: true, parts: null });
  });
});

describe('pdfSplitBySize', () => {
  // Each page weighs its index plus one, in bytes; a file is the sum of its pages.
  const keep = async (indexes: readonly number[]) =>
    new Uint8Array(indexes.reduce((sum, at) => sum + at + 1, 0));

  it('keeps the most pages that fit from where the last ended, each with its bytes', async () => {
    const parts = (await pdfSplitBySize(5, 6, keep))!;
    // 1+2+3 = 6 fits; 4 alone; 5 alone.
    expect(parts.map(({ indexes }) => indexes)).toEqual([[0, 1, 2], [3], [4]]);
    expect(parts.map(({ bytes }) => bytes.byteLength)).toEqual([6, 4, 5]);
  });

  it('makes a page larger than the most a document alone', async () => {
    expect((await pdfSplitBySize(3, 1, keep))!.map(({ indexes }) => indexes)).toEqual([
      [0],
      [1],
      [2],
    ]);
  });

  it('stops past the most parts, and is none where pages cannot be kept', async () => {
    const tiny = async (indexes: readonly number[]) => new Uint8Array(indexes.length * 10);
    expect(await pdfSplitBySize(PDF_SPLIT_MAX_PARTS + 50, 10, tiny)).toHaveLength(
      PDF_SPLIT_MAX_PARTS + 1,
    );
    expect(await pdfSplitBySize(3, 10, async () => null)).toBeNull();
  });
});

describe('pdfSplitNamed', () => {
  it('names each part, or by bookmarks for its bookmark where it has a title', () => {
    expect(pdfSplitNamed([[0], [1]], 'Contract', 'pages', []).map(({ name }) => name)).toEqual([
      'Contract part 1',
      'Contract part 2',
    ]);
    const bookmarks = [
      { page: 0, title: 'Terms' },
      { page: 1, title: '' },
    ];
    expect(pdfSplitNamed([[0], [1]], '', 'bookmarks', bookmarks).map(({ name }) => name)).toEqual([
      'Terms',
      'Untitled PDF part 2',
    ]);
  });
});

describe('splitPdfPages', () => {
  const deps = (): PdfPagesDeps & { store: ReturnType<typeof vi.fn> } => {
    let made = 0;
    return {
      bake: vi.fn(async () => ({
        ok: true as const,
        kind: 'unchanged' as const,
        bytes: Uint8Array.of(1),
        fileName: 'Contract.pdf',
      })),
      keepPages: vi.fn(async (_bytes: Uint8Array, indexes: readonly number[]) =>
        Uint8Array.from(indexes),
      ),
      store: vi.fn(async () => ({ ok: true as const, documentId: `doc-${(made += 1)}` })),
    };
  };
  const request = { count: 5, bookmarks: [], documentName: 'Contract' };

  it('makes each part a PDF document, logged and counted', async () => {
    const given = deps();
    const split = await splitPdfPages({ ...request, ask: { by: 'pages', typed: '2' } }, given);
    expect(split.ok && split.made.map(({ name }) => name)).toEqual([
      'Contract part 1',
      'Contract part 2',
      'Contract part 3',
    ]);
    expect(given.store).toHaveBeenCalledWith('Contract part 3', Uint8Array.of(4));
    expect(track).toHaveBeenCalledWith('Pdf', 'Created', 'Split');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] split by=pages parts=3 made=3 ms=\d+$/),
    );
  });

  it('refuses a split that makes one document, or a field it cannot take, before baking', async () => {
    const given = deps();
    expect(await splitPdfPages({ ...request, ask: { by: 'pages', typed: '9' } }, given)).toEqual({
      ok: false,
      reason: 'field',
      problem: PdfPageSplitsCopy.one,
      made: [],
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] split-refused reason=one made=0');
    expect(
      await splitPdfPages({ ...request, ask: { by: 'pages', typed: 'x' } }, given),
    ).toMatchObject({ ok: false, reason: 'field', problem: PdfPageSplitsCopy.notANumber });
    expect(given.bake).not.toHaveBeenCalled();
  });

  it('splits by file size, each document its weighed bytes', async () => {
    const given = {
      ...deps(),
      keepPages: vi.fn(
        async (_bytes: Uint8Array, indexes: readonly number[]) =>
          new Uint8Array(indexes.length * 400_000),
      ),
    };
    const split = await splitPdfPages({ ...request, ask: { by: 'size', typed: '1' } }, given);
    expect(split.ok && split.made.map(({ name }) => name)).toEqual([
      'Contract part 1',
      'Contract part 2',
      'Contract part 3',
    ]);
    expect(given.store.mock.calls.map(([, bytes]) => (bytes as Uint8Array).byteLength)).toEqual([
      800_000, 800_000, 400_000,
    ]);
  });

  it('refuses by file size where everything fits one document, after weighing', async () => {
    const split = await splitPdfPages({ ...request, ask: { by: 'size', typed: '50' } }, deps());
    expect(split).toMatchObject({ ok: false, reason: 'field', problem: PdfPageSplitsCopy.one });
  });

  it('refuses past the most documents, as a split', async () => {
    const given = deps();
    const split = await splitPdfPages(
      { ...request, count: PDF_SPLIT_MAX_PARTS + 1, ask: { by: 'pages', typed: '1' } },
      given,
    );
    expect(split).toMatchObject({
      ok: false,
      reason: 'too-many',
      problem: PdfPageSplitsCopy.tooMany,
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] split-refused reason=too-many made=0');
    expect(given.bake).not.toHaveBeenCalled();
    // A huge file in one-page parts is counted without listing every page.
    const huge = await splitPdfPages(
      { ...request, count: 100_000, ask: { by: 'pages', typed: '1' } },
      given,
    );
    expect(huge).toMatchObject({ reason: 'too-many' });
  });
});
