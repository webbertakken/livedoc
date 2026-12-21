// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { PageName, PdfLiveChanges, type PdfFileFacts } from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import type { FieldPictureSend } from './pdf-field-picture';
import type { CombineDocumentDeps } from './pdf-combine-documents';
import { PAGES_INSERT_DOCUMENT, PAGES_INSERT_PDF } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfInsertFromPdf } from './usePdfInsertFromPdf';
import { usePdfPageInserts } from './usePdfPageInserts';

// docs/specs/035-pdf-documents/organising-pages.md "Inserting", "Errors", "Telemetry and observability".

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => ({ error: vi.fn(), info: vi.fn() }) }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n% a file of three pages\n');
const PLAIN = new TextEncoder().encode('%PDF-1.7\n% the same, unprotected\n');

const pdfFile = (name = 'Scan.pdf', bytes: Uint8Array = PDF_BYTES) =>
  new File([bytes as BlobPart], name, { type: 'application/pdf' });

/** Another document's reads: a canvas tab written as `PDF_BYTES`. */
const documentsOf = (): CombineDocumentDeps => ({
  loadState: vi.fn(),
  readBlob: vi.fn(),
  bake: vi.fn(),
  loadTab: vi.fn(async () => ({ id: 'tab', name: 'Flows' }) as never),
  writeCanvas: vi.fn(async () => PDF_BYTES.slice()),
  writeSpreadsheet: vi.fn(),
});

function setUp({
  facts = async (): Promise<PdfFileFacts> => ({ kind: 'read', pages: 3 }),
  send = vi.fn<FieldPictureSend>(async () => {}),
  documents = documentsOf(),
}: {
  facts?: (bytes: Uint8Array, password: string | null) => Promise<PdfFileFacts>;
  send?: Mock<FieldPictureSend>;
  documents?: CombineDocumentDeps;
} = {}) {
  const doc = PdfLiveChanges.load();
  const plainFile = vi.fn(async (_bytes: Uint8Array, _password: string | null) => ({
    bytes: PLAIN.slice(),
    pages: 3,
  }));
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedPages: NAMES,
    pages: NAMES.map((name) => ({ name, width: 612, height: 792 })),
    engine: { fileFacts: vi.fn(facts), plainFile },
  } as never;
  const onLanded = vi.fn();
  const hook = renderHook(() => {
    const inserts = usePdfPageInserts({ ready, editing: true, page: 1, onLanded });
    const place = { ownerId: 'owner', documentId: 'this' };
    return {
      inserts,
      fromPdf: usePdfInsertFromPdf({ ready, inserts, send, page: 1, place, documents }),
    };
  });
  const order = () => PdfLiveChanges.pageOrder(doc, NAMES);
  return { doc, hook, order, send, onLanded, plainFile };
}

beforeEach(() => {
  debugLog.mockClear();
  track.mockClear();
});

describe('usePdfInsertFromPdf', () => {
  it('inserts the pages chosen of a file after the page in view, the file kept unprotected', async () => {
    const { doc, hook, order, send, onLanded, plainFile } = setUp();
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    expect(hook.result.current.fromPdf.asking).toEqual({ page: 1, from: 'pdf' });
    await act(() => hook.result.current.fromPdf.choose([pdfFile()]));
    expect(hook.result.current.fromPdf.file).toMatchObject({ name: 'Scan.pdf', pages: 3 });
    act(() => hook.result.current.fromPdf.setRange('3, 1'));
    await act(() => hook.result.current.fromPdf.insert('after'));
    const key = await blobKeyOf(PLAIN.slice());
    expect(plainFile.mock.calls[0]![1]).toBeNull();
    expect(send.mock.calls[0]).toEqual([key, PLAIN]);
    expect(order()).toHaveLength(5);
    const places = PdfLiveChanges.pagePlaces(doc);
    expect([order()[2]!, order()[3]!].map((name) => places.get(name)?.from)).toEqual([
      { file: key, index: 0 },
      { file: key, index: 2 },
    ]);
    expect(hook.result.current.fromPdf.asking).toBeNull();
    expect(hook.result.current.inserts.said).toBe('2 pages inserted after page 2.');
    expect(onLanded).toHaveBeenCalledWith(order()[2]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.Pdf');
    expect(debugLog).toHaveBeenCalledWith(expect.stringMatching(/^\[pdf\] insert-file pages=3 /));
  });

  // files-print-and-sync.md "From an open PDF document": a PDF dropped on a page, its pages inserted beside it.
  it('opens the dialog with a dropped PDF read, beside the page it was dropped on', async () => {
    const { hook } = setUp();
    expect(hook.result.current.fromPdf.offered).toBe(true);
    await act(async () => hook.result.current.fromPdf.insertDropped(2, pdfFile('Dropped.pdf')));
    expect(hook.result.current.fromPdf.asking).toEqual({ page: 2, from: 'pdf' });
    await waitFor(() =>
      expect(hook.result.current.fromPdf.file).toMatchObject({ name: 'Dropped.pdf', pages: 3 }),
    );
  });

  // organising-pages.md "Inserting": Include bookmarks, the file's name its title; unticked, none asked.
  it('asks for the file’s bookmarks under its name where Include bookmarks is ticked, and none where not', async () => {
    const { doc, hook, order } = setUp();
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    expect(hook.result.current.fromPdf.includeBookmarks).toBe(true);
    await act(() => hook.result.current.fromPdf.choose([pdfFile('Scan.pdf')]));
    await act(() => hook.result.current.fromPdf.insert('after'));
    expect(PdfLiveChanges.pagePlaces(doc).get(order()[2]!)?.bookmark).toBe('Scan');
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    act(() => hook.result.current.fromPdf.setIncludeBookmarks(false));
    await act(() => hook.result.current.fromPdf.choose([pdfFile('Scan.pdf')]));
    await act(() => hook.result.current.fromPdf.insert('end'));
    const places = PdfLiveChanges.pagePlaces(doc);
    expect(
      order()
        .slice(-3)
        .map((name) => places.get(name)?.bookmark),
    ).toEqual([undefined, undefined, undefined]);
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    expect(hook.result.current.fromPdf.includeBookmarks).toBe(true);
  });

  it('says a file that is no PDF, and one too large, and inserts nothing', async () => {
    const { hook, order } = setUp();
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    await act(() =>
      hook.result.current.fromPdf.choose([pdfFile('notes.txt', new TextEncoder().encode('hi'))]),
    );
    expect(hook.result.current.fromPdf.problem).toBe('Choose a PDF file, or a LiveDoc document.');
    expect(hook.result.current.fromPdf.file).toBeNull();
    const large = pdfFile('huge.pdf');
    Object.defineProperty(large, 'size', { value: 200_000_000 });
    await act(() => hook.result.current.fromPdf.choose([large]));
    expect(hook.result.current.fromPdf.problem).toBe(
      'huge.pdf is larger than 100 MB, the most LiveDoc holds for one file.',
    );
    expect(debugLog).toHaveBeenCalledWith('[pdf] insert-file-refused reason=not-a-pdf');
    expect(debugLog).toHaveBeenCalledWith('[pdf] insert-file-refused reason=file-too-large');
    expect(order()).toHaveLength(3);
  });

  it('asks a protected file’s password in its row, says a wrong one, and keeps it with the right one', async () => {
    const { hook, plainFile } = setUp({
      facts: async (_bytes, password) =>
        password === 'open'
          ? { kind: 'read', pages: 2 }
          : { kind: 'locked', asks: 'open' as const },
    });
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    await act(() => hook.result.current.fromPdf.choose([pdfFile()]));
    expect(hook.result.current.fromPdf.file).toMatchObject({
      pages: null,
      lock: { asks: 'open', wrong: false },
    });
    await act(() => hook.result.current.fromPdf.unlock('nope'));
    expect(hook.result.current.fromPdf.file?.lock).toEqual({ asks: 'open', wrong: true });
    await act(() => hook.result.current.fromPdf.unlock('open'));
    expect(hook.result.current.fromPdf.file).toMatchObject({ pages: 2, lock: null });
    await act(() => hook.result.current.fromPdf.insert('end'));
    expect(plainFile.mock.calls[0]![1]).toBe('open');
  });

  it('says files full where the file cannot be kept, the dialog open and nothing inserted', async () => {
    const send = vi.fn<FieldPictureSend>(async () => {
      throw new ApiError('store blob', 507, 'usage_exceeded');
    });
    const { hook, order } = setUp({ send });
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_PDF]!.run());
    await act(() => hook.result.current.fromPdf.choose([pdfFile()]));
    await act(() => hook.result.current.fromPdf.insert('start'));
    await waitFor(() =>
      expect(hook.result.current.fromPdf.problem).toBe(
        'Your files are full. Free some space, then try again.',
      ),
    );
    expect(hook.result.current.fromPdf.asking).toEqual({ page: 1, from: 'pdf' });
    expect(order()).toHaveLength(3);
  });

  it('inserts the pages of a LiveDoc document’s tab, written as PDF', async () => {
    const { doc, hook, order } = setUp();
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_DOCUMENT]!.run());
    expect(hook.result.current.fromPdf.asking).toEqual({ page: 1, from: 'document' });
    expect(hook.result.current.fromPdf.choosingDocument).toBe(true);
    const canvas = { id: 'tab', name: 'Flows', kind: 'diagram' } as never;
    await act(() =>
      hook.result.current.fromPdf.addDocument({ id: 'd2', name: 'Flows' }, canvas, false),
    );
    expect(hook.result.current.fromPdf.choosingDocument).toBe(false);
    expect(hook.result.current.fromPdf.file).toMatchObject({ name: 'Flows', pages: 3 });
    await act(() => hook.result.current.fromPdf.insert('end'));
    expect(order()).toHaveLength(6);
    const places = PdfLiveChanges.pagePlaces(doc);
    expect('file' in places.get(order()[5]!)!.from!).toBe(true);
    // organising-pages.md "Inserting": the document's bookmarks under one named for it, asked by the first page.
    expect(
      order()
        .slice(3)
        .map((name) => places.get(name)?.bookmark),
    ).toEqual(['Flows', undefined, undefined]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Pages.LiveDoc');
    expect(hook.result.current.inserts.said).toBe('3 pages inserted at the end.');
  });

  it('closes on Back from the documents with none chosen, and says a document not written', async () => {
    const documents = {
      ...documentsOf(),
      writeCanvas: vi.fn(async () => Promise.reject(new Error('no'))),
    };
    const { hook } = setUp({ documents });
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_DOCUMENT]!.run());
    act(() => hook.result.current.fromPdf.chooseDocument(false));
    expect(hook.result.current.fromPdf.asking).toBeNull();
    act(() => hook.result.current.fromPdf.actions[PAGES_INSERT_DOCUMENT]!.run());
    const canvas = { id: 'tab', name: 'Flows', kind: 'diagram' } as never;
    await act(() =>
      hook.result.current.fromPdf.addDocument({ id: 'd2', name: 'Flows' }, canvas, false),
    );
    expect(hook.result.current.fromPdf.problem).toBe("Flows couldn't be written as a PDF.");
    expect(hook.result.current.fromPdf.file).toBeNull();
  });

  it('is not offered where the deployment keeps no files', () => {
    const doc = PdfLiveChanges.load();
    const ready = {
      binding: { doc },
      undo: pdfUndo(doc),
      storedPages: NAMES,
      pages: NAMES.map((name) => ({ name, width: 612, height: 792 })),
      engine: {},
    } as never;
    const { result } = renderHook(() => {
      const inserts = usePdfPageInserts({ ready, editing: true, page: 0, onLanded: vi.fn() });
      return usePdfInsertFromPdf({ ready, inserts, send: null, page: 0 });
    });
    expect(result.current.actions).toEqual({});
  });
});
