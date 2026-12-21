// docs/specs/035-pdf-documents/files-print-and-sync.md "Printing": Document and marks prints the bake, Document only
// the stored file as it arrived; pages other than all are cut from it; where a browser cannot print a PDF, the chosen
// pages are drawn at PDF_PRINT_DPI with the live marks over them. Each print is logged, a failure by its step.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import {
  FieldBehaviour,
  Mark,
  PageName,
  PdfChange,
  PdfLiveChanges,
  type PageBitmap,
  type PageField,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { makePrint, type PdfPrintDeps } from './pdf-print';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = Uint8Array.of(1, 1, 1);
const BAKED = Uint8Array.of(2, 2, 2);
const CUT = Uint8Array.of(3, 3, 3);
const JOINED = Uint8Array.of(4, 4, 4);
const SUMMARY_PDF = Uint8Array.of(5, 5, 5);
const page = (at: number): PageInfo => ({
  name: PageName.ofObject(at + 3),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
});
const PAGES = [page(0), page(1), page(2)];
const BITMAP: PageBitmap = {
  width: 2,
  height: 2,
  rgba: new Uint8ClampedArray(16),
  toView: [1, 0, 0, -1, 0, 792],
};
const HIGHLIGHT = Mark.highlight({
  id: 'm1',
  page: PAGES[1]!.name,
  quads: [[0, 8, 6, 8, 0, 0, 6, 0]],
  text: 'Hello',
  colour: '#ffd400',
  opacity: 0.5,
  author: 'Ada',
  createdAt: 0,
})!;

function changedDoc(): Y.Doc {
  const doc = new Y.Doc();
  PdfLiveChanges.addMark(doc, HIGHLIGHT);
  return doc;
}

/** A text field of the given name; read-only where asked, holding the file's own value. */
const fieldNamed = (name: string, readOnly = false, value = ''): PageField => ({
  name,
  type: 'text',
  rect: [72, 680, 272, 700],
  value,
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly,
  required: false,
  hidden: false,
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  severalChoices: false,
  signed: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
});

function deps(over: Partial<PdfPrintDeps> = {}): PdfPrintDeps {
  return {
    engine: {
      fields: vi.fn(async () => []),
      bake: vi.fn(async () => ({
        ok: true as const,
        bytes: BAKED,
        kind: 'addition' as const,
        anchorsLost: 0,
        fieldsLost: 0,
        boxFaces: [],
      })),
      cutPages: vi.fn(async () => CUT),
      appendPdf: vi.fn(async () => JOINED),
      drawPage: vi.fn(async () => BITMAP),
    },
    doc: changedDoc(),
    documentName: 'Lease',
    readStored: async () => STORED,
    pages: PAGES,
    pictures: false,
    marksOn: () => [HIGHLIGHT],
    encode: vi.fn(async () => Uint8Array.of(9)),
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('makePrint', () => {
  it('prints the bake of every page, with the marks', async () => {
    const made = await makePrint({ pages: null, marks: true }, deps());
    expect(made).toEqual({ ok: true, way: 'pdf', bytes: BAKED });
    expect(debugLog).toHaveBeenCalledWith('[pdf] printed pages=3 marks=yes fields=values way=pdf');
  });

  it('prints the stored file as it arrived for Document only, cut to the pages chosen', async () => {
    const given = deps();
    const made = await makePrint({ pages: [0, 2], marks: false }, given);
    expect(given.engine.bake).not.toHaveBeenCalled();
    expect(given.engine.cutPages).toHaveBeenCalledWith(STORED, [0, 2]);
    expect(made).toEqual({ ok: true, way: 'pdf', bytes: CUT });
    expect(debugLog).toHaveBeenCalledWith('[pdf] printed pages=2 marks=no fields=values way=pdf');
  });

  // files-print-and-sync.md "Printing": Blank bakes every fillable field emptied, from a copy; the document is unchanged.
  it('prints Blank from a copy whose fillable fields are emptied, the document left as it is', async () => {
    const doc = changedDoc();
    PdfChange.apply(doc, PdfChange.fill({ field: 'name', value: 'Ada', by: 'Ada', at: 1 }), null);
    const given = deps({ doc });
    vi.mocked(given.engine.fields).mockResolvedValue([fieldNamed('name'), fieldNamed('id', true)]);
    const made = await makePrint({ pages: null, marks: true, blank: true }, given);
    expect(made).toEqual({ ok: true, way: 'pdf', bytes: BAKED });
    const baked = PdfLiveChanges.load([vi.mocked(given.engine.bake).mock.calls[0]![0]]);
    expect(PdfLiveChanges.fieldValues(baked).map((v) => [v.field, v.value])).toEqual([
      ['name', ''],
    ]);
    expect(PdfLiveChanges.marks(baked)).toHaveLength(1);
    expect(PdfLiveChanges.fieldValues(doc)[0]?.value).toBe('Ada');
    expect(debugLog).toHaveBeenCalledWith('[pdf] printed pages=3 marks=yes fields=blank way=pdf');
  });

  it('prints Blank with Document only from the stored file, its own values emptied and no mark', async () => {
    const given = deps();
    vi.mocked(given.engine.fields).mockResolvedValue([fieldNamed('city', false, 'Delft')]);
    await makePrint({ pages: null, marks: false, blank: true }, given);
    const baked = PdfLiveChanges.load([vi.mocked(given.engine.bake).mock.calls[0]![0]]);
    expect(PdfLiveChanges.marks(baked)).toEqual([]);
    expect(PdfLiveChanges.fieldValues(baked).map((v) => [v.field, v.value])).toEqual([
      ['city', ''],
    ]);
  });

  it('carries the page a guard refused the bake for', async () => {
    const guard = { page: 1, reason: 'readback' as const };
    const refused = deps({
      engine: {
        fields: async () => [],
        bake: async () => ({ ok: false as const, refusal: 'edit-guard' as const, guard }),
        cutPages: async () => CUT,
        appendPdf: async () => null,
        drawPage: async () => BITMAP,
      },
    });
    expect(await makePrint({ pages: null, marks: true }, refused)).toEqual({
      ok: false,
      step: 'bake',
      guard,
    });
  });

  it('says which step failed: the bake, or the cut', async () => {
    const refused = deps({
      engine: {
        fields: async () => [],
        bake: async () => ({ ok: false as const, refusal: 'reopen' as const }),
        cutPages: async () => CUT,
        appendPdf: async () => null,
        drawPage: async () => BITMAP,
      },
    });
    expect(await makePrint({ pages: null, marks: true }, refused)).toEqual({
      ok: false,
      step: 'bake',
    });
    const uncut = deps({
      engine: {
        fields: async () => [],
        bake: async () => ({ ok: false as const, refusal: 'reopen' as const }),
        cutPages: async () => null,
        appendPdf: async () => null,
        drawPage: async () => BITMAP,
      },
    });
    expect(await makePrint({ pages: [1], marks: false }, uncut)).toEqual({
      ok: false,
      step: 'cut',
    });
    expect(debugLog).toHaveBeenCalledWith('[pdf] print-failed step=cut');
  });

  it('draws the chosen pages at the print resolution, the marks over them where they print', async () => {
    const given = deps({ pictures: true });
    const made = await makePrint({ pages: [1], marks: true }, given);
    expect(given.engine.drawPage).toHaveBeenCalledWith(1, 150 / 72, 0, [], 'print');
    expect(given.encode).toHaveBeenCalledWith(
      { bitmap: BITMAP, marks: [HIGHLIGHT], page: PAGES[1] },
      0.92,
    );
    expect(made).toEqual({
      ok: true,
      way: 'pictures',
      pictures: [{ jpeg: Uint8Array.of(9), width: 612, height: 792 }],
    });
    await makePrint({ pages: null, marks: false }, given);
    expect(given.encode).toHaveBeenLastCalledWith(
      { bitmap: BITMAP, marks: [], page: PAGES[2] },
      0.92,
    );
    expect(debugLog).toHaveBeenCalledWith(
      '[pdf] printed pages=3 marks=no fields=values way=pictures',
    );
  });

  it('fails at drawing where a page cannot be drawn or encoded', async () => {
    const undrawn = deps({
      pictures: true,
      engine: {
        fields: async () => [],
        bake: async () => ({ ok: false as const, refusal: 'reopen' as const }),
        cutPages: async () => null,
        appendPdf: async () => null,
        drawPage: async () => null,
      },
    });
    expect(await makePrint({ pages: null, marks: true }, undrawn)).toEqual({
      ok: false,
      step: 'draw',
    });
    const unencoded = deps({ pictures: true, encode: async () => null });
    expect(await makePrint({ pages: [0], marks: true }, unencoded)).toEqual({
      ok: false,
      step: 'draw',
    });
  });

  // "Printing": Document, marks and a comments summary prints the summary after the pages.
  describe('with a comments summary', () => {
    const SUMMARY = { title: 'Comments on Lease', count: '1 comment thread', sections: [] };

    it('appends the summary’s own pages to the one PDF, of the threads on the pages printed', async () => {
      const summaryOf = vi.fn(() => SUMMARY);
      const writeSummary = vi.fn(async () => SUMMARY_PDF);
      const given = deps({ summaryOf, writeSummary });
      const made = await makePrint({ pages: [1], marks: true, summary: true }, given);
      expect(summaryOf).toHaveBeenCalledWith([1]);
      expect(writeSummary).toHaveBeenCalledWith(SUMMARY);
      expect(given.engine.appendPdf).toHaveBeenCalledWith(CUT, SUMMARY_PDF);
      expect(made).toEqual({ ok: true, way: 'pdf', bytes: JOINED });
      expect(debugLog).toHaveBeenCalledWith(
        '[pdf] printed pages=1 marks=summary fields=values way=pdf',
      );
    });

    it('writes the summary as text after the pictures', async () => {
      const made = await makePrint(
        { pages: null, marks: true, summary: true },
        deps({ pictures: true, summaryOf: () => SUMMARY }),
      );
      expect(made).toMatchObject({
        ok: true,
        way: 'pictures',
        summary: 'Comments on Lease\n1 comment thread\n',
      });
    });

    it('prints the pages alone where no thread is on them', async () => {
      const made = await makePrint(
        { pages: null, marks: true, summary: true },
        deps({ summaryOf: () => null }),
      );
      expect(made).toEqual({ ok: true, way: 'pdf', bytes: BAKED });
      expect(debugLog).toHaveBeenCalledWith(
        '[pdf] printed pages=3 marks=yes fields=values way=pdf',
      );
    });

    it('fails at the summary where it cannot be written or joined', async () => {
      const unwritten = deps({ summaryOf: () => SUMMARY, writeSummary: async () => null });
      expect(await makePrint({ pages: null, marks: true, summary: true }, unwritten)).toEqual({
        ok: false,
        step: 'summary',
      });
      const unjoined = deps({ summaryOf: () => SUMMARY, writeSummary: async () => SUMMARY_PDF });
      unjoined.engine.appendPdf = async () => null;
      expect(await makePrint({ pages: null, marks: true, summary: true }, unjoined)).toEqual({
        ok: false,
        step: 'summary',
      });
      expect(debugLog).toHaveBeenCalledWith('[pdf] print-failed step=summary');
    });
  });
});
