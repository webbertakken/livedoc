import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NAME_MAX_LENGTH } from '@livedoc/document';
import { PDF_SPLIT_MAX_PARTS } from '@livedoc/pdf-documents';
import {
  extractPdfPages,
  pdfExtractName,
  pdfExtractParts,
  pdfPageRuns,
  PdfPageExtractsCopy,
} from './pdf-page-extract';
import { PdfPagesDocumentsCopy, type PdfPagesDeps } from './pdf-pages-documents';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Extract.

const { track, debugLog } = vi.hoisted(() => ({ track: vi.fn(), debugLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const BAKED = Uint8Array.of(1, 2, 3);

const depsOf = (overrides: Partial<PdfPagesDeps> = {}) => {
  let made = 0;
  const deps = {
    bake: vi.fn(async () => ({
      ok: true as const,
      kind: 'rewrite' as const,
      bytes: BAKED,
      fileName: 'Contract.pdf',
    })),
    keepPages: vi.fn(async (_bytes: Uint8Array, indexes: readonly number[]) =>
      Uint8Array.from(indexes),
    ),
    store: vi.fn(async () => ({ ok: true as const, documentId: `doc-${(made += 1)}` })),
    ...overrides,
  };
  return deps;
};

const request = {
  indexes: [3, 1, 2],
  as: 'one' as const,
  documentName: 'Contract',
  deleting: false,
};

beforeEach(() => {
  track.mockClear();
  debugLog.mockClear();
});

describe('pdfPageRuns', () => {
  it('numbers the pages as runs, in order', () => {
    expect(pdfPageRuns([6, 1, 2, 3])).toBe('2-4, 7');
    expect(pdfPageRuns([0])).toBe('1');
    expect(pdfPageRuns([4, 4, 0, 2])).toBe('1, 3, 5');
  });
});

describe('pdfExtractName', () => {
  it('names an extract for its document and pages', () => {
    expect(pdfExtractName('Contract', [2])).toBe('Contract, page 3');
    expect(pdfExtractName('Contract', [1, 2, 3, 6])).toBe('Contract, pages 2-4, 7');
  });

  it('names an untitled one so, and keeps within a name’s length', () => {
    expect(pdfExtractName('  ', [0])).toBe('Untitled PDF, page 1');
    expect(pdfExtractName('x'.repeat(400), [0]).length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
  });
});

describe('pdfExtractParts', () => {
  it('is one part of every page, or one a page, in the live order', () => {
    expect(pdfExtractParts([3, 1, 2], 'one')).toEqual([[1, 2, 3]]);
    expect(pdfExtractParts([3, 1, 1], 'each')).toEqual([[1], [3]]);
  });
});

describe('extractPdfPages', () => {
  it('bakes once and stores the pages kept of the bake as one PDF document', async () => {
    const deps = depsOf();
    const extracted = await extractPdfPages(request, deps);
    expect(extracted).toEqual({
      ok: true,
      made: [{ documentId: 'doc-1', name: 'Contract, pages 2-4' }],
    });
    expect(deps.bake).toHaveBeenCalledTimes(1);
    expect(deps.keepPages).toHaveBeenCalledWith(BAKED, [1, 2, 3]);
    expect(deps.store).toHaveBeenCalledWith('Contract, pages 2-4', Uint8Array.of(1, 2, 3));
    expect(track).toHaveBeenCalledWith('Pdf', 'Created', 'Extract');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] extract pages=3 made=1 deleted=false ms=\d+$/),
    );
  });

  it('makes one PDF document a page, each named for its page', async () => {
    const deps = depsOf();
    const extracted = await extractPdfPages({ ...request, as: 'each', deleting: true }, deps);
    expect(extracted.ok && extracted.made.map(({ name }) => name)).toEqual([
      'Contract, page 2',
      'Contract, page 3',
      'Contract, page 4',
    ]);
    expect(deps.bake).toHaveBeenCalledTimes(1);
    expect(debugLog).toHaveBeenCalledWith(expect.stringContaining('made=3 deleted=true'));
  });

  it('refuses one a page past the most documents, before baking', async () => {
    const deps = depsOf();
    const indexes = Array.from({ length: PDF_SPLIT_MAX_PARTS + 1 }, (_, at) => at);
    const extracted = await extractPdfPages({ ...request, indexes, as: 'each' }, deps);
    expect(extracted).toEqual({
      ok: false,
      reason: 'too-many',
      problem: 'Extract makes at most 500 PDF documents at once.',
      made: [],
    });
    expect(deps.bake).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] extract-refused reason=too-many made=0');
    // As many as the most is no refusal.
    const most = indexes.slice(1);
    expect((await extractPdfPages({ ...request, indexes: most, as: 'each' }, deps)).ok).toBe(true);
  });

  it('makes nothing where the bake is refused, and says it as Download does', async () => {
    const deps = depsOf({ bake: async () => ({ ok: false, refusal: 'faces-unavailable' }) });
    const extracted = await extractPdfPages(request, deps);
    expect(extracted).toMatchObject({ ok: false, reason: 'bake', made: [] });
    expect(!extracted.ok && extracted.problem).toContain('need a font that didn');
    expect(deps.store).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('stops at a document refused, keeping those made, and says how many', async () => {
    const store = vi
      .fn<PdfPagesDeps['store']>()
      .mockResolvedValueOnce({ ok: true, documentId: 'doc-1' })
      .mockResolvedValueOnce({ ok: false, refusal: 'usage_exceeded' });
    const extracted = await extractPdfPages({ ...request, as: 'each' }, depsOf({ store }));
    expect(extracted).toEqual({
      ok: false,
      reason: 'usage_exceeded',
      problem:
        "1 of 3 PDF documents were made. This file doesn't fit in the file storage that is left.",
      made: [{ documentId: 'doc-1', name: 'Contract, page 2' }],
    });
    expect(store).toHaveBeenCalledTimes(2);
    expect(debugLog).toHaveBeenCalledWith('[pdf] extract-refused reason=usage_exceeded made=1');
  });

  it('stops where the pages cannot be kept', async () => {
    const extracted = await extractPdfPages(request, depsOf({ keepPages: async () => null }));
    expect(extracted).toEqual({
      ok: false,
      reason: 'cut',
      problem: PdfPagesDocumentsCopy.failed,
      made: [],
    });
  });

  it('makes nothing of no pages', async () => {
    const deps = depsOf();
    expect(await extractPdfPages({ ...request, indexes: [] }, deps)).toEqual({
      ok: true,
      made: [],
    });
    expect(deps.bake).not.toHaveBeenCalled();
  });
});

describe('PdfPageExtractsCopy', () => {
  it('says what was made', () => {
    expect(PdfPageExtractsCopy.title(1, 2)).toBe('Extract page 3');
    expect(PdfPageExtractsCopy.title(4, 0)).toBe('Extract 4 pages');
    expect(PdfPagesDocumentsCopy.made(['Contract, page 3'])).toBe(
      '“Contract, page 3” made, beside this one.',
    );
    expect(PdfPagesDocumentsCopy.made(['a', 'b', 'c', 'd'])).toBe(
      '4 PDF documents made, beside this one.',
    );
  });
});
