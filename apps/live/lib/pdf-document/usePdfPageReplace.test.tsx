// @vitest-environment jsdom
import { pngOfSize } from '@livedoc/api-schema/testing-photos';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PDF_PICTURE_MAX_BYTES,
  PageName,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PdfFileFacts,
} from '@livedoc/pdf-documents';
import type { CombineDocumentDeps } from './pdf-combine-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import type { FieldPictureSend } from './pdf-field-picture';
import { PAGES_REPLACE } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfPageReplace } from './usePdfPageReplace';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Replace, Choose a LiveDoc
// document…; "Errors";
// "Telemetry and observability".

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n% a file of five pages\n');
const PLAIN = new TextEncoder().encode('%PDF-1.7\n% the same, unprotected\n');
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const CROP = [10, 10, 602, 782] as const;
const BAKED = new TextEncoder().encode('%PDF-1.7\n% the document baked\n');
const CANVAS = { id: 'tab', name: 'Flows', kind: 'diagram' } as never;
const PDF_TAB = { id: 'pdf', name: 'Roadmap', kind: 'pdf' } as never;

const fileOf = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);

/** A drawing that reads any picture at 1200 × 800. */
const drawing = {
  read: vi.fn(async () => ({ width: 1200, height: 800, held: null })),
  encode: vi.fn(async () => PNG.slice()),
  page: vi.fn(),
} as unknown as PictureDrawing<unknown>;

/** Another document's reads: a canvas tab written as `PDF_BYTES`, a PDF document whose bake waits for a password. */
const documentsOf = (extra: Partial<CombineDocumentDeps> = {}): CombineDocumentDeps => ({
  loadState: vi.fn(async () => {
    const changed = PdfLiveChanges.load();
    PdfChangeset.apply(changed, [PdfChange.turnPage(PageName.ofObject(3), null, 90)!]);
    return {
      update: PdfLiveChanges.encode(changed),
      stateVector: Uint8Array.of(0),
      storedFile: 'a'.repeat(64) as BlobKey,
    };
  }),
  readBlob: vi.fn(async () => PDF_BYTES.slice()),
  bake: vi.fn(async (_waiting, password: string | null) =>
    password === 'open'
      ? ({ ok: true, bytes: BAKED.slice() } as const)
      : ({ ok: false, reason: 'password' } as const),
  ),
  loadTab: vi.fn(async () => ({ id: 'tab', name: 'Flows' }) as never),
  writeCanvas: vi.fn(async () => PDF_BYTES.slice()),
  writeSpreadsheet: vi.fn(),
  ...extra,
});

function setUp({
  send = vi.fn<FieldPictureSend>(async () => {}),
  chosen = [] as readonly PageName[],
  facts = async (): Promise<PdfFileFacts> => ({ kind: 'read', pages: 5 }),
  documents = documentsOf(),
}: {
  send?: Mock<FieldPictureSend>;
  chosen?: readonly PageName[];
  facts?: (bytes: Uint8Array) => Promise<PdfFileFacts>;
  documents?: CombineDocumentDeps;
} = {}) {
  const doc = PdfLiveChanges.load();
  const plainFile = vi.fn(async (_bytes: Uint8Array, _password: string | null) => ({
    bytes: PLAIN.slice(),
    pages: 5,
  }));
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: `blob-${Math.random()}`,
    storedPages: NAMES,
    pages: NAMES.map((name, at) => ({
      name,
      width: 612,
      height: 792,
      rotation: at === 2 ? 90 : 0,
    })),
    engine: {
      fileFacts: vi.fn(facts),
      plainFile,
      pageBoxes: vi.fn(async (indexes: readonly number[]) =>
        indexes.map(() => ({ media: [0, 0, 612, 792], crop: CROP })),
      ),
    },
  } as never;
  const place = { ownerId: 'owner', documentId: 'this' };
  const hook = renderHook(() =>
    usePdfPageReplace({ ready, editing: true, page: 1, chosen, send, drawing, place, documents }),
  );
  return { doc, hook, send, plainFile };
}

beforeEach(() => {
  debugLog.mockClear();
  track.mockClear();
});

describe('usePdfPageReplace', () => {
  it('replaces the page in view by a page of a PDF, fitted to the page as shown, said politely', async () => {
    const { doc, hook, send } = setUp();
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    expect(hook.result.current.asking).toEqual([1]);
    await act(() => hook.result.current.choosePdf([fileOf('Scan.pdf', PDF_BYTES)]));
    expect(hook.result.current.file).toMatchObject({ name: 'Scan.pdf', pages: 5 });
    act(() => hook.result.current.setFromPage('4'));
    await act(() => hook.result.current.replace());
    const key = await blobKeyOf(PLAIN.slice());
    expect(send.mock.calls[0]).toEqual([key, PLAIN]);
    expect(PdfLiveChanges.pageContents(doc).get(NAMES[1]!)).toEqual({
      file: key,
      index: 3,
      box: CROP,
      turn: 0,
    });
    expect(hook.result.current.asking).toBeNull();
    expect(hook.result.current.said).toBe('Page 2 replaced.');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Pages.Replaced');
  });

  it('replaces the selected pages one for one, each at its own turn', async () => {
    const { doc, hook } = setUp({ chosen: [NAMES[0]!, NAMES[2]!] });
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    expect(hook.result.current.asking).toEqual([0, 2]);
    await act(() => hook.result.current.choosePdf([fileOf('Scan.pdf', PDF_BYTES)]));
    act(() => hook.result.current.setFromPage('2'));
    await act(() => hook.result.current.replace());
    const contents = PdfLiveChanges.pageContents(doc);
    expect([contents.get(NAMES[0]!), contents.get(NAMES[2]!)]).toMatchObject([
      { index: 1, turn: 0 },
      { index: 2, turn: 90 },
    ]);
    expect(hook.result.current.said).toBe('2 pages replaced.');
  });

  it('refuses a From page that leaves too few pages, replacing nothing', async () => {
    const { doc, hook, send } = setUp({ chosen: NAMES });
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    await act(() => hook.result.current.choosePdf([fileOf('Scan.pdf', PDF_BYTES)]));
    act(() => hook.result.current.setFromPage('4'));
    await act(() => hook.result.current.replace());
    expect(send).not.toHaveBeenCalled();
    expect(PdfLiveChanges.pageContents(doc).size).toBe(0);
    expect(debugLog).toHaveBeenCalledWith('[pdf] replace-refused reason=too-few');
  });

  it('replaces by a picture, kept as a page’s, and asks before drawing a large one smaller', async () => {
    const { doc, hook, send } = setUp();
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    act(() => hook.result.current.setWith('picture'));
    const large = pngOfSize(PDF_PICTURE_MAX_BYTES + 1);
    await act(() => hook.result.current.choosePicture([fileOf('logo.png', large)]));
    expect(hook.result.current.picture?.name).toBe('logo.png');
    // Every byte, compared natively: a matcher that walks ten million of them takes seconds.
    expect(Buffer.compare(hook.result.current.picture!.larger!, large)).toBe(0);
    await act(() => hook.result.current.scaleDown());
    expect(hook.result.current.picture?.kept?.picture).toEqual({
      type: 'png',
      width: 1200,
      height: 800,
    });
    await act(() => hook.result.current.replace());
    const key = await blobKeyOf(PNG.slice());
    expect(send.mock.calls[0]![0]).toBe(key);
    expect(PdfLiveChanges.pageContents(doc).get(NAMES[1]!)).toEqual({
      picture: { key, type: 'png', width: 1200, height: 800 },
      box: CROP,
      turn: 0,
    });
  });

  it('says a picture that cannot be read', async () => {
    const { hook } = setUp();
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    act(() => hook.result.current.setWith('picture'));
    await act(() =>
      hook.result.current.choosePicture([fileOf('notes.txt', new TextEncoder().encode('hi'))]),
    );
    expect(hook.result.current.problem).toMatch(/couldn’t be read/);
    expect(hook.result.current.picture).toBeNull();
  });

  it('replaces by pages of a LiveDoc document’s tab, written as PDF, its row named for it', async () => {
    const { doc, hook, send } = setUp();
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    act(() => hook.result.current.documentSource!.listDocuments(true));
    expect(hook.result.current.documentSource?.choosingDocument).toBe(true);
    await act(() =>
      hook.result.current.documentSource!.addDocument({ id: 'd2', name: 'Flows' }, CANVAS, false),
    );
    expect(hook.result.current.documentSource?.choosingDocument).toBe(false);
    expect(hook.result.current.file).toMatchObject({ name: 'Flows', pages: 5 });
    act(() => hook.result.current.setFromPage('2'));
    await act(() => hook.result.current.replace());
    const key = await blobKeyOf(PLAIN.slice());
    expect(send).toHaveBeenCalledWith(key, PLAIN);
    expect(PdfLiveChanges.pageContents(doc).get(NAMES[1]!)).toMatchObject({ file: key, index: 1 });
    expect(hook.result.current.said).toBe('Page 2 replaced.');
  });

  it('asks a protected PDF document’s password in its row, and bakes it once given', async () => {
    const documents = documentsOf();
    const { hook, plainFile } = setUp({
      documents,
      facts: async (bytes) =>
        bytes.byteLength === BAKED.byteLength
          ? { kind: 'read', pages: 4 }
          : { kind: 'locked', asks: 'open' },
    });
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    await act(() =>
      hook.result.current.documentSource!.addDocument(
        { id: 'd3', name: 'Roadmap' },
        PDF_TAB,
        false,
      ),
    );
    expect(hook.result.current.file).toMatchObject({
      name: 'Roadmap',
      pages: null,
      lock: { asks: 'open', wrong: false },
    });
    await act(() => hook.result.current.unlock('wrong'));
    expect(hook.result.current.file?.lock).toEqual({ asks: 'open', wrong: true });
    await act(() => hook.result.current.unlock('open'));
    expect(documents.bake).toHaveBeenLastCalledWith(expect.anything(), 'open');
    expect(hook.result.current.file).toMatchObject({ pages: 4, lock: null });
    await act(() => hook.result.current.replace());
    expect(plainFile).toHaveBeenCalledWith(BAKED, null);
  });

  it('says a document not written, and leaves the list on Back with Replace pages still open', async () => {
    const documents = documentsOf({
      writeCanvas: vi.fn(async () => Promise.reject(new Error('no'))),
    });
    const { hook } = setUp({ documents });
    act(() => hook.result.current.actions[PAGES_REPLACE]!.run());
    act(() => hook.result.current.documentSource!.listDocuments(true));
    act(() => hook.result.current.documentSource!.listDocuments(false));
    expect(hook.result.current.asking).toEqual([1]);
    await act(() =>
      hook.result.current.documentSource!.addDocument({ id: 'd2', name: 'Flows' }, CANVAS, false),
    );
    expect(hook.result.current.problem).toBe("Flows couldn't be written as a PDF.");
    expect(hook.result.current.file).toBeNull();
  });

  it('offers no LiveDoc document where this document is not known', () => {
    const doc = PdfLiveChanges.load();
    const ready = { binding: { doc }, pages: [] } as never;
    const { result } = renderHook(() =>
      usePdfPageReplace({ ready, editing: true, page: 0, send: vi.fn(), drawing }),
    );
    expect(result.current.documentSource).toBeNull();
  });

  it('is not offered where the deployment keeps no files', () => {
    const doc = PdfLiveChanges.load();
    const ready = {
      binding: { doc },
      pages: NAMES.map((name) => ({ name, width: 612, height: 792, rotation: 0 })),
    } as never;
    const { result } = renderHook(() =>
      usePdfPageReplace({ ready, editing: true, page: 0, send: null, drawing }),
    );
    expect(result.current.actions[PAGES_REPLACE]).toBeUndefined();
  });
});
