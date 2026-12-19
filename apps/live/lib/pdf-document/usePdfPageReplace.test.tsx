// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { PDF_PICTURE_MAX_BYTES, PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import type { FieldPictureSend } from './pdf-field-picture';
import { PAGES_REPLACE } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfPageReplace } from './usePdfPageReplace';

// docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing": Replace; "Errors";
// "Telemetry and observability".

const { debugLog, track } = vi.hoisted(() => ({ debugLog: vi.fn(), track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n% a file of five pages\n');
const PLAIN = new TextEncoder().encode('%PDF-1.7\n% the same, unprotected\n');
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const CROP = [10, 10, 602, 782] as const;

const fileOf = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);

/** A drawing that reads any picture at 1200 × 800. */
const drawing = {
  read: vi.fn(async () => ({ width: 1200, height: 800, held: null })),
  encode: vi.fn(async () => PNG.slice()),
  page: vi.fn(),
} as unknown as PictureDrawing<unknown>;

function setUp({
  send = vi.fn<FieldPictureSend>(async () => {}),
  chosen = [] as readonly PageName[],
} = {}) {
  const doc = PdfLiveChanges.load();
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
      fileFacts: vi.fn(async () => ({ kind: 'read', pages: 5 })),
      plainFile: vi.fn(async () => ({ bytes: PLAIN.slice(), pages: 5 })),
      pageBoxes: vi.fn(async (indexes: readonly number[]) =>
        indexes.map(() => ({ media: [0, 0, 612, 792], crop: CROP })),
      ),
    },
  } as never;
  const hook = renderHook(() =>
    usePdfPageReplace({ ready, editing: true, page: 1, chosen, send, drawing }),
  );
  return { doc, hook, send: send as Mock<FieldPictureSend> };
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
    const large = new Uint8Array(PDF_PICTURE_MAX_BYTES + 1);
    large.set(PNG);
    await act(() => hook.result.current.choosePicture([fileOf('logo.png', large)]));
    expect(hook.result.current.picture).toMatchObject({ name: 'logo.png', larger: large });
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
