// @vitest-environment jsdom
import { pngOfSize } from '@livedoc/api-schema/testing-photos';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageInfo, PageObject, StampPicture } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import { INSERT_PICTURE, PICTURE_ALT_TEXT, REPLACE_PICTURE, SAVE_PICTURE } from './pdf-menus';
import { PAGE_PICTURE_COPY } from './pdf-page-picture';
import { PdfObjectSelection } from './pdf-object-selection';
import { PdfTextBoxTool } from './pdf-text-box-tool';
import { objectKey, type PdfObjectEdits } from './usePdfObjectEdits';
import { pageBoxOf, pictureFileOf, SAVE_PICTURE_FAILED, usePdfPictures } from './usePdfPictures';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));
const { track } = await import('@/lib/telemetry');
const { downloadBlob } = await import('@/lib/download-blob');

// objects.md "Pictures": Insert > Picture, a drop and a paste put a picture on a page, its alt text asked at once; one
// too large is added smaller once asked; Format's Replace picture, Alt text and Save picture act on the picture
// selected; a refusal is said in the spec's words; none of it is offered outside Editing.

const PNG = new Uint8Array(64);
PNG.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
const PAGES = [
  { name: 'p:3', width: 612, height: 792, rotation: 0, label: null },
  { name: 'p:9', width: 612, height: 792, rotation: 0, label: null },
] satisfies PageInfo[];
// Page space to view space, as a page of 612 by 792 is shown upright.
const MATRIX = [1, 0, 0, -1, 0, 792] as const;
const STORED: PageObject = { name: 'o:1', kind: 'picture', bounds: [300, 600, 420, 680] };
const GREEN: StampPicture = {
  key: 'a'.repeat(64) as StampPicture['key'],
  type: 'png',
  width: 4,
  height: 2,
};

const drawing: PictureDrawing<string> = {
  read: async () => ({ width: 200, height: 100, held: 'picture' }),
  encode: async () => PNG,
  page: async () => null,
};

function setUp({
  editing = true,
  send = vi.fn(async () => {}),
  choose = vi.fn(async () => new Uint8Array(PNG)),
  read = vi.fn(async () => new Uint8Array(JPEG)),
  pictures = new Map<string, StampPicture>(),
}: {
  editing?: boolean;
  send?: ReturnType<typeof vi.fn> | null;
  choose?: ReturnType<typeof vi.fn>;
  read?: ReturnType<typeof vi.fn>;
  pictures?: Map<string, StampPicture>;
} = {}) {
  const edits = {
    alts: new Map<string, string>(),
    pictures,
    tool: PdfTextBoxTool.create(),
    selection: PdfObjectSelection.create(),
    add: vi.fn((_page: number, _picture: StampPicture, box: PageObject['bounds']) => ({
      name: 'n:new' as PageObject['name'],
      kind: 'picture' as const,
      bounds: box,
    })),
    describe: vi.fn(() => true),
    replace: vi.fn(() => true),
  } as unknown as PdfObjectEdits;
  const engine = {
    pageMatrix: vi.fn(async () => MATRIX),
    objectPicture: vi.fn(async () => ({
      type: 'image/jpeg' as const,
      bytes: new Uint8Array(JPEG),
    })),
  };
  const pagesElement = document.createElement('div');
  const page = document.createElement('div');
  page.dataset.pdfPage = '2';
  pagesElement.append(page);
  document.body.append(pagesElement);
  const onProblem = vi.fn();
  const view = renderHook(() =>
    usePdfPictures({
      edits,
      engine,
      pages: PAGES,
      page: 0,
      turns: 0,
      pagesElement,
      send: send as never,
      readPicture: read as never,
      documentName: 'Report',
      editing,
      onProblem,
      drawing: drawing as PictureDrawing<unknown>,
      choose: choose as never,
    }),
  );
  return { edits, engine, view, onProblem, send, read, page, pagesElement };
}

describe('the pictures added', () => {
  it('puts a chosen picture on the page in view, centred at its natural size, and asks its alt text', async () => {
    const { edits, view, send } = setUp();
    act(() => view.result.current.actions[INSERT_PICTURE]!.run());
    await waitFor(() => expect(edits.add).toHaveBeenCalled());
    expect(send).toHaveBeenCalled();
    expect(edits.add).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ type: 'png', width: 200, height: 100 }),
      [231, 358.5, 381, 433.5],
      'Insert',
    );
    await waitFor(() => expect(view.result.current.asking).not.toBeNull());
    expect(view.result.current.asking!.alt).toBe('');
    act(() => view.result.current.asking!.apply('  A chart  '));
    expect(edits.describe).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ name: 'n:new' }),
      'A chart',
    );
    expect(view.result.current.asking).toBeNull();
  });

  it('asks before adding one too large, and adds it smaller once asked', async () => {
    const big = pngOfSize(10_485_761);
    const { edits, view } = setUp({ choose: vi.fn(async () => big) });
    act(() => view.result.current.actions[INSERT_PICTURE]!.run());
    await waitFor(() => expect(view.result.current.larger).toBe(true));
    expect(edits.add).not.toHaveBeenCalled();
    act(() => view.result.current.scaleDown());
    await waitFor(() => expect(edits.add).toHaveBeenCalled());
    expect(view.result.current.larger).toBe(false);
  });

  it('says why a picture was not added', async () => {
    const { edits, view, onProblem } = setUp({
      send: vi.fn(async () => Promise.reject(new Error('offline'))),
    });
    act(() => view.result.current.actions[INSERT_PICTURE]!.run());
    await waitFor(() => expect(onProblem).toHaveBeenCalledWith(PAGE_PICTURE_COPY.failed));
    expect(edits.add).not.toHaveBeenCalled();
  });

  it('puts a dropped picture where it was dropped, on the page dropped on', async () => {
    const { edits, page } = setUp();
    vi.spyOn(page, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 612,
      height: 792,
    } as DOMRect);
    const file = new File([PNG], 'chart.png', { type: 'image/png' });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.assign(drop, { clientX: 300, clientY: 392, dataTransfer: { files: [file] } });
    act(() => {
      page.dispatchEvent(drop);
    });
    expect(drop.defaultPrevented).toBe(true);
    await waitFor(() => expect(edits.add).toHaveBeenCalled());
    expect(edits.add).toHaveBeenCalledWith(1, expect.anything(), [225, 362.5, 375, 437.5], 'Drop');
  });

  it('puts a pasted picture on the page in view, and leaves a paste into a field to it', async () => {
    const { edits } = setUp();
    const file = new File([PNG], 'chart.png', { type: 'image/png' });
    const input = document.createElement('input');
    document.body.append(input);
    const intoField = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(intoField, { clipboardData: { files: [file], getData: () => '' } });
    input.dispatchEvent(intoField);
    expect(intoField.defaultPrevented).toBe(false);
    const paste = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(paste, { clipboardData: { files: [file], getData: () => '' } });
    act(() => {
      document.body.dispatchEvent(paste);
    });
    expect(paste.defaultPrevented).toBe(true);
    await waitFor(() =>
      expect(edits.add).toHaveBeenCalledWith(0, expect.anything(), expect.anything(), 'Paste'),
    );
  });

  it('offers nothing outside Editing, or where files are not stored', () => {
    expect(setUp({ editing: false }).view.result.current.actions).toEqual({});
    expect(setUp({ send: null }).view.result.current.actions).toEqual({});
  });
});

describe('the picture selected', () => {
  it('is replaced by another chosen, asked its alt text, and offers nothing for a shape', async () => {
    const { edits, view } = setUp();
    expect(view.result.current.actions[REPLACE_PICTURE]).toBeUndefined();
    act(() => edits.selection.set({ page: 0, object: { ...STORED, name: 'o:0', kind: 'shape' } }));
    expect(view.result.current.actions[REPLACE_PICTURE]).toBeUndefined();
    act(() => edits.selection.set({ page: 0, object: { ...STORED, alt: 'From the file' } }));
    act(() => view.result.current.actions[REPLACE_PICTURE]!.run());
    await waitFor(() => expect(edits.replace).toHaveBeenCalled());
    expect(edits.replace).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ name: 'o:1' }),
      expect.objectContaining({ type: 'png' }),
    );
    act(() => view.result.current.actions[PICTURE_ALT_TEXT]!.run());
    expect(view.result.current.asking!.alt).toBe('From the file');
  });

  it('saves a picture of the file as it holds it, counted', async () => {
    const { edits, view, engine } = setUp();
    act(() => edits.selection.set({ page: 0, object: STORED }));
    act(() => view.result.current.actions[SAVE_PICTURE]!.run());
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(engine.objectPicture).toHaveBeenCalledWith(0, 1);
    expect(vi.mocked(downloadBlob).mock.calls.at(-1)![1]).toBe('Report picture.jpg');
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Picture');
  });

  it('saves a picture put in its place from its own bytes, and says when it cannot', async () => {
    const pictures = new Map([[objectKey(0, 'o:1'), GREEN]]);
    const { edits, view, read, onProblem } = setUp({ pictures });
    act(() => edits.selection.set({ page: 0, object: STORED }));
    act(() => view.result.current.actions[SAVE_PICTURE]!.run());
    await waitFor(() => expect(read).toHaveBeenCalledWith(GREEN.key));
    await waitFor(() =>
      expect(vi.mocked(downloadBlob).mock.calls.at(-1)![1]).toBe('Report picture.png'),
    );
    read.mockRejectedValueOnce(new Error('gone'));
    act(() => view.result.current.actions[SAVE_PICTURE]!.run());
    await waitFor(() => expect(onProblem).toHaveBeenCalledWith(SAVE_PICTURE_FAILED));
  });
});

describe('a page’s box and a picture file', () => {
  it('carries a page’s corners back to page space', () => {
    expect(pageBoxOf(MATRIX, { width: 612, height: 792 })).toEqual([0, 0, 612, 792]);
    expect(pageBoxOf([0, 0, 0, 0, 0, 0], { width: 612, height: 792 })).toBeNull();
  });

  it('takes the first picture file of many', () => {
    const text = new File(['x'], 'a.txt', { type: 'text/plain' });
    const picture = new File([PNG], 'b.png', { type: 'image/png' });
    expect(pictureFileOf([text, picture])).toBe(picture);
    expect(pictureFileOf([text])).toBeNull();
    expect(pictureFileOf(null)).toBeNull();
  });
});
