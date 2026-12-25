// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "A watermark": a picture or a PDF chosen in the dialog, where files
// are kept, is kept as a blob of the document as soon as it is read and lands in the fields; a picture too large is
// drawn smaller only when asked; a protected PDF asks its password first; the watermark made draws its file, read
// from the document and handed to the engine once.
import { pngOfSize } from '@livedoc/api-schema/testing-photos';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { PDF_PICTURE_MAX_BYTES, PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import { INSERT_WATERMARK_ADD } from './pdf-menus';
import { pdfUndo } from './pdf-undo';
import { usePdfWatermarks } from './usePdfWatermarks';

const { debugLog } = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

afterEach(() => vi.clearAllMocks());

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode('%PDF-1.7\n% another\n');
const PLAIN = new TextEncoder().encode('%PDF-1.7\n% another, unprotected\n');
const fileOf = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);

const drawing = {
  read: vi.fn(async () => ({ width: 300, height: 200, held: null })),
  encode: vi.fn(async () => PNG.slice()),
  page: vi.fn(),
} as unknown as PictureDrawing<unknown>;

function setUp(asks: 'open' | null = null) {
  const doc = PdfLiveChanges.load();
  const engine = {
    watermarks: vi.fn(async () => ({ sets: new Map(), unreadable: 0 })),
    artifactsFound: vi.fn(async () => ({ headers: 0, watermarks: 0, backgrounds: 0 })),
    showWatermarks: vi.fn(async () => {}),
    fileFacts: vi.fn(async (_bytes: Uint8Array, password: string | null) =>
      asks && password !== 'secret'
        ? ({ kind: 'locked', asks } as const)
        : ({ kind: 'read', pages: 4 } as const),
    ),
    plainFile: vi.fn(async () => ({ bytes: PLAIN.slice(), pages: 4 })),
  };
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    storedFile: 'blob-1',
    pages: [3, 5].map((n) => ({
      name: PageName.ofObject(n),
      rotation: 0,
      width: 595,
      height: 842,
      label: null,
    })),
    engine,
  } as never;
  const send = vi.fn(async (_key: string, _bytes: Uint8Array) => {});
  const readPicture = vi.fn(async () => PNG.slice());
  const hook = renderHook(() =>
    usePdfWatermarks({ ready, editing: true, readPicture, send, drawing }),
  );
  act(() => hook.result.current.actions[INSERT_WATERMARK_ADD]!.run());
  return { doc, engine, hook, send, readPicture };
}

const formOf = (hook: ReturnType<typeof setUp>['hook']) => {
  const view = hook.result.current.view;
  if (view.phase !== 'editing') throw new Error('not editing');
  return view.form;
};

describe('a picture watermark', () => {
  it('keeps the picture as it is chosen, and draws it from the bytes kept', async () => {
    const { doc, engine, hook, send, readPicture } = setUp();
    act(() => hook.result.current.change({ ...formOf(hook), source: 'picture' }));
    await act(() => hook.result.current.source!.choosePicture([fileOf('logo.png', PNG)]));
    const key = await blobKeyOf(PNG.slice());
    expect(send).toHaveBeenCalledWith(key, expect.any(Uint8Array));
    expect(formOf(hook).picture).toEqual({
      picture: { key, type: 'png', width: 300, height: 200 },
      name: 'logo.png',
    });
    act(() => hook.result.current.write());
    expect([...PdfLiveChanges.watermarks(doc).values()]).toEqual([
      expect.objectContaining({ name: 'logo.png', scale: { percent: 50, relative: true } }),
    ]);
    await waitFor(() =>
      expect(engine.showWatermarks).toHaveBeenLastCalledWith(
        [expect.objectContaining({ set: expect.objectContaining({ name: 'logo.png' }) })],
        [],
        new Map([[key, PNG]]),
      ),
    );
    // Drawn from the bytes kept: the document serves the blob only once a change names it.
    expect(readPicture).not.toHaveBeenCalled();
  });

  it('asks before drawing a large one smaller, and says one it cannot read', async () => {
    const { hook } = setUp();
    act(() => hook.result.current.change({ ...formOf(hook), source: 'picture' }));
    const large = pngOfSize(PDF_PICTURE_MAX_BYTES + 1);
    await act(() => hook.result.current.source!.choosePicture([fileOf('big.png', large)]));
    expect(hook.result.current.source!.larger).toBe('big.png');
    expect(formOf(hook).picture).toBeNull();
    await act(() => hook.result.current.source!.scaleDown());
    expect(formOf(hook).picture?.name).toBe('big.png');
    await act(() =>
      hook.result.current.source!.choosePicture([
        fileOf('notes.txt', new TextEncoder().encode('hi')),
      ]),
    );
    expect(hook.result.current.source!.problem).toMatch(/couldn’t be read/);
  });
});

describe('a page watermark', () => {
  it('keeps the PDF with its protection lifted once its password is given, on page 1', async () => {
    const { engine, hook, send } = setUp('open');
    act(() => hook.result.current.change({ ...formOf(hook), source: 'page' }));
    await act(() => hook.result.current.source!.choosePdf([fileOf('letterhead.pdf', PDF)]));
    expect(hook.result.current.source!.locked?.lock).toEqual({ asks: 'open', wrong: false });
    expect(send).not.toHaveBeenCalled();
    await act(() => hook.result.current.source!.unlock('wrong'));
    expect(hook.result.current.source!.locked?.lock?.wrong).toBe(true);
    await act(() => hook.result.current.source!.unlock('secret'));
    expect(engine.plainFile).toHaveBeenCalledWith(expect.any(Uint8Array), 'secret');
    const key = await blobKeyOf(PLAIN.slice());
    expect(send.mock.calls[0]?.[0]).toBe(key);
    expect(formOf(hook)).toMatchObject({
      file: { key, name: 'letterhead.pdf', pages: 4 },
      page: '1',
    });
    expect(hook.result.current.source!.locked).toBeNull();
  });

  it('says a file that is no PDF', async () => {
    const { hook } = setUp();
    act(() => hook.result.current.change({ ...formOf(hook), source: 'page' }));
    await act(() => hook.result.current.source!.choosePdf([fileOf('notes.txt', PNG)]));
    expect(hook.result.current.source!.problem).toBeTruthy();
    expect(formOf(hook).file).toBeNull();
  });
});

describe('without kept files', () => {
  it('offers words alone', () => {
    const doc = PdfLiveChanges.load();
    const engine = {
      watermarks: vi.fn(async () => null),
      artifactsFound: vi.fn(async () => null),
    };
    const ready = { binding: { doc }, engine } as never;
    const { result } = renderHook(() => usePdfWatermarks({ ready, editing: true }));
    expect(result.current.source).toBeNull();
  });
});
