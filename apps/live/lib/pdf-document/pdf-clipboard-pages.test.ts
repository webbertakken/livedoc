// organising-pages.md "Inserting" (Insert ▸ From the clipboard: a picture before text, a picture's page of its size,
// text's pages in the Default font between the margins, what text keeps), "Limits", "Errors".
import { pngOfSize } from '@livedoc/api-schema/testing-photos';
import { describe, expect, it, vi } from 'vitest';
import {
  ADDED_LOOK,
  PDF_CLIPBOARD_KIND,
  PDF_CLIPBOARD_TEXT_MAX_CHARS,
  PDF_MIN_PAGE_POINTS,
  PDF_PICTURE_MAX_BYTES,
  type TextBoxEdit,
} from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import {
  CLIPBOARD_PAGES_REFUSED,
  PdfClipboardPagesCopy,
  clipboardText,
  makeClipboardPages,
  picturePageSize,
  readClipboardForPages,
  textChunks,
  textPageLook,
  textPages,
  type ClipboardLine,
  type ClipboardReading,
} from './pdf-clipboard-pages';
import { PAGE_PICTURE_COPY } from './pdf-page-picture';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (size = 64): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(Math.max(size, PNG.length));
  bytes.set(PNG);
  return bytes;
};
const A4 = { width: 595.28, height: 841.89 };

/** A clipboard item of these types, each type's blob as given. */
const item = (blobs: Record<string, Blob>): ClipboardItem =>
  ({
    types: Object.keys(blobs),
    getType: async (type: string) => blobs[type]!,
    presentationStyle: 'unspecified',
  }) as unknown as ClipboardItem;

const named = (name: string) => Object.assign(new Error(name), { name });

describe('clipboardText', () => {
  it('reads line endings as breaks, keeps tabs, and leaves out other controls and the white space round it', () => {
    expect(clipboardText('\n\n  One\r\nTwo\rThree\tfour\u0007\u0000\n\n  ')).toBe(
      'One\nTwo\nThree\tfour',
    );
  });

  it('reads a LiveDoc copy of objects, of any version, and nothing but white space, as no text', () => {
    expect(clipboardText(JSON.stringify({ kind: PDF_CLIPBOARD_KIND, version: 9 }))).toBe('');
    expect(clipboardText(' \n\t ')).toBe('');
    expect(clipboardText(`Notes on ${PDF_CLIPBOARD_KIND}`)).toBe(`Notes on ${PDF_CLIPBOARD_KIND}`);
  });
});

describe('readClipboardForPages', () => {
  it('takes a picture before text', async () => {
    const clipboard: ClipboardReading = {
      read: async () => [
        item({ 'text/plain': new Blob(['words']), 'image/png': new Blob([png()]) }),
      ],
      readText: async () => 'words',
    };
    const held = await readClipboardForPages(clipboard);
    expect(held.kind).toBe('picture');
    expect(held.kind === 'picture' && [...held.bytes.slice(0, 8)]).toEqual(PNG);
  });

  it('takes text where there is no picture, kept by its rules', async () => {
    const clipboard: ClipboardReading = {
      read: async () => [item({ 'text/plain': new Blob(['  Hello\r\n']) })],
      readText: async () => 'unread',
    };
    expect(await readClipboardForPages(clipboard)).toEqual({ kind: 'text', text: 'Hello' });
  });

  it('reads the text alone where the browser reads no more of the clipboard', async () => {
    expect(await readClipboardForPages({ readText: async () => 'Plain' })).toEqual({
      kind: 'text',
      text: 'Plain',
    });
    const failing: ClipboardReading = {
      read: async () => Promise.reject(named('DataError')),
      readText: async () => 'Fallback',
    };
    expect(await readClipboardForPages(failing)).toEqual({ kind: 'text', text: 'Fallback' });
  });

  it('refuses a clipboard the browser will not let be read, an empty one, and text past the limit', async () => {
    const denied: ClipboardReading = {
      read: async () => Promise.reject(named('NotAllowedError')),
      readText: async () => 'never',
    };
    expect(await readClipboardForPages(denied)).toEqual({ kind: 'refused', reason: 'denied' });
    expect(
      await readClipboardForPages({ readText: async () => Promise.reject(named('Any')) }),
    ).toEqual({
      kind: 'refused',
      reason: 'denied',
    });
    expect(await readClipboardForPages({ read: async () => [], readText: async () => '' })).toEqual(
      {
        kind: 'refused',
        reason: 'empty',
      },
    );
    const long = 'a'.repeat(PDF_CLIPBOARD_TEXT_MAX_CHARS + 1);
    expect(await readClipboardForPages({ readText: async () => long })).toEqual({
      kind: 'refused',
      reason: 'too-long',
    });
    const most = 'a'.repeat(PDF_CLIPBOARD_TEXT_MAX_CHARS);
    expect((await readClipboardForPages({ readText: async () => most })).kind).toBe('text');
  });
});

describe('picturePageSize', () => {
  it('gives a pixel three quarters of a point, each side within a page’s', () => {
    expect(picturePageSize(1920, 1080)).toEqual([1440, 810]);
    expect(picturePageSize(2, 800)).toEqual([PDF_MIN_PAGE_POINTS, 600]);
  });
});

describe('textPageLook', () => {
  it('sets the box an inch in on A4, at 12 points, as many lines as fit between the margins', () => {
    const { look, lines } = textPageLook(A4, 'Lora');
    expect(look).toEqual({
      at: { x: 72, y: A4.height - 72 - 0.8 * 12 },
      width: A4.width - 144,
      size: 12,
      font: 'Lora',
    });
    // An ascent, 47 leadings of 14.4 and a descent: 12 + 676.8 = 688.8, within 697.89.
    expect(lines).toBe(48);
  });

  it('keeps an eighth of a small page’s shorter side as its margin, and one line at least', () => {
    expect(textPageLook({ width: 200, height: 400 }, 'Arimo').look.at.x).toBe(25);
    expect(textPageLook({ width: 20, height: 10 }, 'Arimo').lines).toBe(1);
  });
});

describe('textChunks', () => {
  it('cuts at a line break where one comes, else after a space, else anywhere, never inside a pair', () => {
    expect(textChunks('ab\ncd\nef', 6)).toEqual(['ab\ncd\n', 'ef']);
    expect(textChunks('abc def ghi', 6)).toEqual(['abc ', 'def ', 'ghi']);
    expect(textChunks('abcdefgh', 3)).toEqual(['abc', 'def', 'gh']);
    expect(textChunks('ab😀cd', 3)).toEqual(['ab', '😀c', 'd']);
    expect(textChunks('short')).toEqual(['short']);
  });
});

describe('textPages', () => {
  const lines = (...ranges: [number, number][]): ClipboardLine[] =>
    ranges.map(([start, end]) => ({ start, end }));

  it('runs the chunks’ lines on and cuts them every page’s worth, trimmed', () => {
    const chunks = ['one\ntwo\n', 'three\n\nfour'];
    const laid = [lines([0, 4], [4, 8], [8, 8]), lines([0, 6], [6, 7], [7, 11])];
    expect(textPages(chunks, laid, 2)).toEqual(['one\ntwo', 'three', 'four']);
  });

  it('drops a page left blank', () => {
    expect(textPages(['a\n\n\n\nb'], [lines([0, 2], [2, 3], [3, 4], [4, 5], [5, 6])], 2)).toEqual([
      'a',
      'b',
    ]);
  });
});

/** A browser that reads a picture of `size`, and encodes a drawing in `bytesAt(width)` bytes. */
function drawingOf(
  size: { width: number; height: number },
  bytesAt: (width: number) => number = () => 100,
): PictureDrawing<unknown> {
  return {
    read: vi.fn(async () => ({ ...size, held: 'picture' })),
    encode: vi.fn(async (_held, at: { width: number }) => png(bytesAt(at.width))),
    page: vi.fn(async () => null),
  };
}

const laidAs =
  (perLine: number) =>
  async (edit: TextBoxEdit): Promise<{ layout: { angle: number; lines: never[] } }> => {
    const text = edit.text.map(({ text: words }) => words).join('');
    const out: { start: number; end: number; baseline: number; size: number; x: number[] }[] = [];
    for (let start = 0; start < text.length; start += perLine)
      out.push({
        start,
        end: Math.min(start + perLine, text.length),
        baseline: 0,
        size: 12,
        x: [],
      });
    return { layout: { angle: 0, lines: out as never[] } };
  };

describe('makeClipboardPages', () => {
  const deps = {
    lay: laidAs(10),
    page: 0,
    size: A4,
    font: 'Arimo',
    drawing: drawingOf({ width: 800, height: 600 }),
    send: vi.fn(async () => {}),
  };

  it('keeps a picture for the document on a page of its size it fills', async () => {
    const made = await makeClipboardPages({ kind: 'picture', bytes: png() }, deps);
    expect(made).toMatchObject({ ok: true, kind: 'picture', smaller: false });
    const page = made.ok ? made.pages[0]! : null;
    expect(page?.size).toEqual([600, 450]);
    expect(page?.content).toMatchObject({
      picture: { type: 'png', width: 800, height: 600 },
      box: [0, 0, 600, 450],
      turn: 0,
    });
    expect(deps.send).toHaveBeenCalledTimes(1);
  });

  it('draws one too large smaller without asking, and says so', async () => {
    const big = pngOfSize(PDF_PICTURE_MAX_BYTES + 1);
    const made = await makeClipboardPages(
      { kind: 'picture', bytes: big },
      { ...deps, drawing: drawingOf({ width: 2000, height: 1000 }, (width) => width * 1000) },
    );
    expect(made).toMatchObject({ ok: true, smaller: true });
  });

  it('refuses a picture where the deployment keeps no files, or the browser reads none', async () => {
    expect(
      await makeClipboardPages({ kind: 'picture', bytes: png() }, { ...deps, send: null }),
    ).toEqual({
      ok: false,
      reason: 'failed',
    });
    const unread = new Uint8Array(8);
    expect(await makeClipboardPages({ kind: 'picture', bytes: unread }, deps)).toEqual({
      ok: false,
      reason: 'unreadable',
    });
  });

  it('makes text a box a page in the Default font, cut by the lines that fit', async () => {
    const text = 'x'.repeat(48 * 10 + 5);
    const made = await makeClipboardPages({ kind: 'text', text }, { ...deps, font: 'Lora' });
    expect(made).toMatchObject({ ok: true, kind: 'text' });
    const pages = made.ok ? made.pages : [];
    expect(pages).toHaveLength(2);
    expect(pages[0]!.size).toEqual([A4.width, A4.height]);
    expect(pages[0]!.box).toMatchObject({
      kind: 'added',
      font: 'Lora',
      size: 12,
      at: [72, 760.29],
    });
    expect(pages[0]!.box?.runs).toEqual([{ text: 'x'.repeat(480) }]);
    expect(pages[1]!.box?.runs).toEqual([{ text: 'xxxxx' }]);
  });

  it('lays text out a box’s worth at a time, and refuses it where the layout fails', async () => {
    const lay = vi.fn(laidAs(1000));
    await makeClipboardPages({ kind: 'text', text: 'y'.repeat(120_000) }, { ...deps, lay });
    expect(lay).toHaveBeenCalledTimes(3);
    expect(lay.mock.calls[0]![0].text).toEqual([{ text: 'y'.repeat(50_000), look: ADDED_LOOK }]);
    expect(
      await makeClipboardPages({ kind: 'text', text: 'z' }, { ...deps, lay: async () => null }),
    ).toEqual({
      ok: false,
      reason: 'unlaid',
    });
  });
});

describe('CLIPBOARD_PAGES_REFUSED', () => {
  it('says each refusal in the spec’s words', () => {
    expect(CLIPBOARD_PAGES_REFUSED.empty).toBe('The clipboard holds no picture or text to insert.');
    expect(CLIPBOARD_PAGES_REFUSED.denied).toBe(
      "LiveDoc couldn't read the clipboard. Allow it in your browser, then try again.",
    );
    expect(CLIPBOARD_PAGES_REFUSED['too-long']).toBe(
      'That text is too long to insert. Copy at most 200,000 characters.',
    );
    expect(CLIPBOARD_PAGES_REFUSED.files_full).toBe(PAGE_PICTURE_COPY.files_full);
    expect(PdfClipboardPagesCopy.picture('after', 2, true)).toBe(
      'Picture inserted after page 3, drawn smaller to fit.',
    );
    expect(PdfClipboardPagesCopy.text(4, 'end', 0)).toBe('4 pages of text inserted at the end.');
    expect(PdfClipboardPagesCopy.text(1, 'start', 0)).toBe('1 page of text inserted at the start.');
  });
});
