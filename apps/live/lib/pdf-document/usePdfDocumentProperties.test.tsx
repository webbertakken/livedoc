// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Properties", "Description": File > Properties for everyone who reads
// the document, read as it opens, the live changes over the file's; Apply an Editor's in Editing, one undo step, said
// politely; a read that fails said, one that lands after Close dropped.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  InitialView,
  PageName,
  PdfCertifiedChanges,
  PdfChangeset,
  PdfLiveChanges,
  type PdfPropertiesRead,
} from '@livedoc/pdf-documents';
import { DOCUMENT_PROPERTIES } from './pdf-menus';
import {
  applyPdfProperties,
  PDF_PROPERTIES_COPY,
  pdfDateShown,
  pdfInitialViewShown,
  pdfPageSizeText,
  pdfPropertiesFacts,
} from './pdf-document-properties';
import { pdfUndo } from './pdf-undo';
import { usePdfDocumentProperties } from './usePdfDocumentProperties';

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

afterEach(() => vi.clearAllMocks());

const READ: PdfPropertiesRead = {
  standard: { title: 'Contract', author: 'Ada', subject: '', keywords: '' },
  custom: [{ name: 'Client', value: 'Acme' }],
  creator: 'Writer',
  producer: '',
  created: 'D:20260102030405Z',
  modified: 'not a date',
  tagged: true,
  conformance: ['PDF/A-2b', 'PDF/UA-1'],
  linearised: false,
  xmp: 'read',
  initialView: InitialView.none(),
};

const NAMES = [3, 5].map(PageName.ofObject);

function readyOf(documentProperties: () => Promise<PdfPropertiesRead | null> = async () => READ) {
  const doc = PdfLiveChanges.load();
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    pages: NAMES.map((name) => ({ name, rotation: 0, width: 595.28, height: 841.89, label: null })),
    bytes: 1_234_567,
    version: '1.7',
    engine: { documentProperties: vi.fn(documentProperties) },
  } as never;
  return { doc, ready };
}

const opened = (ready: never, editing = true) =>
  renderHook(() => usePdfDocumentProperties({ ready, editing, name: 'Contract.pdf' }));

describe('what the Description shows', () => {
  it('reads a PDF date or an XMP date in the person’s locale, and what is no date as written', () => {
    expect(pdfDateShown('D:20260102030405Z')).toBe(
      new Date(Date.UTC(2026, 0, 2, 3, 4, 5)).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    );
    expect(pdfDateShown('2026-01-02T03:04:05Z')).toBe(pdfDateShown('D:20260102030405Z'));
    expect(pdfDateShown('not a date')).toBe('not a date');
    expect(pdfDateShown('')).toBe(PDF_PROPERTIES_COPY.none);
  });

  it('gives a page’s size in millimetres, named where it is a standard one', () => {
    expect(pdfPageSizeText({ width: 595.28, height: 841.89 })).toBe('210 × 297 mm (A4)');
    expect(pdfPageSizeText({ width: 792, height: 612 })).toBe('279.4 × 215.9 mm (Letter)');
    expect(pdfPageSizeText({ width: 100, height: 100 })).toBe('35.3 × 35.3 mm');
  });

  it('lists the facts in order, None where the file gives none', () => {
    const facts = new Map(
      pdfPropertiesFacts(READ, {
        name: 'Contract.pdf',
        firstPage: { width: 595.28, height: 841.89 },
        pages: 1_200,
        bytes: 1_234_567,
        version: null,
      }),
    );
    expect([...facts.keys()]).toEqual([
      'File name',
      'Created',
      'Modified',
      'Application',
      'PDF producer',
      'PDF version',
      'Page size',
      'Pages',
      'File size',
      'Tagged PDF',
      'Conformance',
      'Fast web view',
    ]);
    expect(facts.get('PDF producer')).toBe('None');
    expect(facts.get('PDF version')).toBe('None');
    expect(facts.get('Pages')).toBe('1,200');
    expect(facts.get('File size')).toBe('1.2 MB');
    expect(facts.get('Tagged PDF')).toBe('Yes');
    expect(facts.get('Conformance')).toBe('PDF/A-2b, PDF/UA-1');
    expect(facts.get('Fast web view')).toBe('No');
  });
});

describe('Apply', () => {
  const before = { standard: READ.standard, custom: READ.custom };

  it('makes what changed one undo step, counted and logged', () => {
    const { doc, ready } = readyOf();
    const { undo } = ready as unknown as { undo: ReturnType<typeof pdfUndo> };
    const count = applyPdfProperties({ doc, undo, page: NAMES[0]! }, READ, before, {
      standard: { ...before.standard, title: 'Lease', author: '' },
      custom: [],
    });
    expect(count).toBe(3);
    expect(PdfLiveChanges.properties(doc)).toEqual({
      standard: { title: 'Lease', author: '' },
      custom: new Map([['Client', null]]),
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Properties');
    expect(debugLog).toHaveBeenCalledWith('[pdf] properties-set count=2');
    undo.undo();
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
  });

  it('sets the properties entry already there, so another person’s stands', () => {
    const { doc } = readyOf();
    PdfChangeset.apply(doc, [{ root: 'document', id: 'properties', put: { subject: 'Rent' } }]);
    applyPdfProperties({ doc, undo: null, page: NAMES[0]! }, READ, before, {
      ...before,
      standard: { ...before.standard, title: 'Lease' },
    });
    expect(PdfLiveChanges.properties(doc).standard).toEqual({ title: 'Lease', subject: 'Rent' });
  });

  it('makes the initial view one undo step with the properties, another person’s part standing', () => {
    const { doc, ready } = readyOf();
    const { undo } = ready as unknown as { undo: ReturnType<typeof pdfUndo> };
    PdfChangeset.apply(doc, [{ root: 'document', id: 'initialView', put: { display: 'two' } }]);
    const count = applyPdfProperties(
      { doc, undo, page: NAMES[0]! },
      READ,
      before,
      { ...before, standard: { ...before.standard, title: 'Lease' } },
      { page: NAMES[1]!, zoom: 'fit-page' },
    );
    expect(count).toBe(3);
    expect(PdfLiveChanges.initialView(doc)).toEqual({
      page: NAMES[1],
      zoom: 'fit-page',
      display: 'two',
    });
    expect(pdfInitialViewShown(doc, READ)).toEqual({
      page: NAMES[1],
      zoom: 'fit-page',
      display: 'two',
      panel: false,
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'InitialView');
    undo.undo();
    expect(PdfLiveChanges.initialView(doc)).toEqual({ display: 'two' });
    expect(PdfLiveChanges.properties(doc).standard).toEqual({});
  });

  it('changes nothing where nothing changed', () => {
    const { doc } = readyOf();
    expect(applyPdfProperties({ doc, undo: null, page: NAMES[0]! }, READ, before, before)).toBe(0);
    expect(track).not.toHaveBeenCalled();
  });

  it('is refused on a certified file, logged by name', () => {
    const { doc } = readyOf();
    PdfCertifiedChanges.hold(doc, 'fields');
    const count = applyPdfProperties({ doc, undo: null, page: NAMES[0]! }, READ, before, {
      ...before,
      standard: { ...before.standard, title: 'Lease' },
    });
    expect(count).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] properties-refused reason=pdf_certified');
  });
});

describe('usePdfDocumentProperties', () => {
  it('opens from File > Properties, reading, then the file’s with the live changes over them', async () => {
    const { doc, ready } = readyOf();
    PdfChangeset.apply(doc, [{ root: 'document', id: 'properties', put: { title: 'Lease' } }]);
    const { result } = opened(ready, false);
    act(() => result.current.actions[DOCUMENT_PROPERTIES]!.run());
    expect(result.current.view.phase).toBe('reading');
    await waitFor(() => expect(result.current.view.phase).toBe('ready'));
    const view = result.current.view;
    if (view.phase !== 'ready') throw new Error('unread');
    expect(view.shown.standard.title).toBe('Lease');
    expect(new Map(view.facts).get('File name')).toBe('Contract.pdf');
    expect(new Map(view.facts).get('Page size')).toBe('210 × 297 mm (A4)');
    expect(result.current.editable).toBe(false);
  });

  it('says properties that cannot be read', async () => {
    const { ready } = readyOf(async () => null);
    const { result } = opened(ready);
    act(() => result.current.open());
    await waitFor(() => expect(result.current.view.phase).toBe('failed'));
  });

  it('says and logs a read that throws', async () => {
    const { ready } = readyOf(async () => {
      throw new Error('stopped');
    });
    const { result } = opened(ready);
    act(() => result.current.open());
    await waitFor(() => expect(result.current.view.phase).toBe('failed'));
    expect(debugLog).toHaveBeenCalledWith('[pdf] properties-failed', 'Error: stopped');
  });

  it('drops a read that lands after Close', async () => {
    let answer: (read: PdfPropertiesRead) => void = () => {};
    const { ready } = readyOf(() => new Promise((resolve) => (answer = resolve)));
    const { result } = opened(ready);
    act(() => result.current.open());
    act(() => result.current.close());
    await act(async () => answer(READ));
    expect(result.current.view.phase).toBe('closed');
  });

  it('applies in Editing, said politely, and closes; elsewhere changes nothing', async () => {
    const { doc, ready } = readyOf();
    const reading = opened(ready, false);
    act(() => reading.result.current.open());
    await waitFor(() => expect(reading.result.current.view.phase).toBe('ready'));
    act(() =>
      reading.result.current.apply({
        standard: { ...READ.standard, title: 'Lease' },
        custom: READ.custom,
      }),
    );
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);

    const { result } = opened(ready);
    act(() => result.current.open());
    await waitFor(() => expect(result.current.view.phase).toBe('ready'));
    act(() =>
      result.current.apply({ standard: { ...READ.standard, title: 'Lease' }, custom: READ.custom }),
    );
    expect(PdfLiveChanges.properties(doc).standard).toEqual({ title: 'Lease' });
    expect(result.current.said).toBe(PDF_PROPERTIES_COPY.applied);
    expect(result.current.view.phase).toBe('closed');
  });

  it('offers nothing until the pages are ready', () => {
    const { result } = renderHook(() =>
      usePdfDocumentProperties({ ready: null, editing: true, name: '' }),
    );
    expect(result.current.actions).toEqual({});
  });
});

describe('Security and Fonts as their tabs ask', () => {
  it('reads Security with the file’s permissions and how many signatures, and Fonts as read', async () => {
    const doc = PdfLiveChanges.load();
    const permissions = {
      print: false,
      printSharp: false,
      changeContent: true,
      copy: true,
      mark: true,
      fill: true,
      organise: true,
    };
    const fonts = { fonts: [], cut: false };
    const ready = {
      binding: { doc },
      pages: [],
      permissions,
      engine: {
        documentSecurity: async () => ({
          encryption: null,
          wanted: new Map(),
          scripts: 0,
          cut: false,
        }),
        signatures: async () => [{}, {}],
        documentFonts: async () => fonts,
      },
    } as never;
    const { result } = opened(ready);
    expect(await result.current.readSecurity()).toMatchObject({ permissions, signatures: 2 });
    expect(await result.current.readFonts()).toBe(fonts);
  });
});
