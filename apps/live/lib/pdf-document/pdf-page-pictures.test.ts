// docs/specs/035-pdf-documents/files-print-and-sync.md "Pages as pictures": the pages chosen drawn as they read, with
// every live mark over them, as PNG or JPEG at a resolution from 72 to PDF_PICTURE_MAX_DPI, a page past
// PDF_PICTURE_MAX_PIXELS drawn smaller; one page one file, several one zip.
import { describe, expect, it, vi } from 'vitest';
import { listZip } from '@livedoc/office-packages';
import {
  PDF_PICTURE_JPEG_QUALITY,
  PDF_PICTURE_MAX_PIXELS,
  type Mark,
  type PageBitmap,
  type PageInfo,
} from '@livedoc/pdf-documents';
import {
  makePagePictures,
  pictureDpiTaken,
  pictureScale,
  type PagePicturesDeps,
} from './pdf-page-pictures';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const BITMAP = { width: 2, height: 2, rgba: new Uint8ClampedArray(16), toView: [1, 0, 0, 1, 0, 0] };
const page = (name: string, width = 612, height = 792) => ({ name, width, height }) as PageInfo;
const MARK = { id: 'm' } as unknown as Mark;

const depsOf = (more: Partial<PagePicturesDeps> = {}): PagePicturesDeps => ({
  engine: { drawPage: vi.fn(async () => BITMAP as unknown as PageBitmap) },
  pages: [page('a'), page('b'), page('c')],
  marksOn: vi.fn((shown: PageInfo) => (String(shown.name) === 'b' ? [MARK] : [])),
  documentName: 'Report',
  encode: vi.fn(async () => Uint8Array.of(1, 2, 3)),
  ...more,
});

describe('pictureDpiTaken', () => {
  it('takes a whole number of dots an inch from 72 to 600', () => {
    expect([72, 150, 600].every(pictureDpiTaken)).toBe(true);
    expect([71, 601, 150.5, Number.NaN].some(pictureDpiTaken)).toBe(false);
  });
});

describe('pictureScale', () => {
  it('draws a page at its resolution, a point a 72nd of an inch', () => {
    expect(pictureScale({ width: 612, height: 792 }, 144)).toBe(2);
  });

  it('draws a page past the most pixels smaller, its shape kept', () => {
    const scale = pictureScale({ width: 2000, height: 2000 }, 600);
    expect(2000 * scale * (2000 * scale)).toBeCloseTo(PDF_PICTURE_MAX_PIXELS, -2);
  });
});

describe('makePagePictures', () => {
  it('draws one page as one file, named as the document, with its marks over it', async () => {
    const deps = depsOf();
    const made = await makePagePictures({ pages: [1], format: 'png', dpi: 144 }, deps);
    expect(made).toEqual({
      ok: true,
      fileName: 'Report.png',
      type: 'image/png',
      bytes: Uint8Array.of(1, 2, 3),
    });
    expect(deps.engine.drawPage).toHaveBeenCalledWith(1, 2);
    expect(deps.encode).toHaveBeenCalledWith(
      { bitmap: BITMAP, marks: [MARK], page: deps.pages[1] },
      PDF_PICTURE_JPEG_QUALITY,
      'image/png',
    );
  });

  it('zips several pages, each by its number in the document', async () => {
    const made = await makePagePictures({ pages: null, format: 'jpeg', dpi: 72 }, depsOf());
    if (!made.ok) throw new Error('not made');
    expect(made).toMatchObject({ fileName: 'Report.zip', type: 'application/zip' });
    expect(listZip(made.bytes)).toMatchObject({
      ok: true,
      entries: [
        expect.objectContaining({ name: 'Report page 1.jpg' }),
        expect.objectContaining({ name: 'Report page 2.jpg' }),
        expect.objectContaining({ name: 'Report page 3.jpg' }),
      ],
    });
  });

  it('names an untitled document as an untitled PDF', async () => {
    const made = await makePagePictures(
      { pages: [0], format: 'jpeg', dpi: 72 },
      depsOf({ documentName: '' }),
    );
    expect(made).toMatchObject({ fileName: 'Untitled PDF.jpg', type: 'image/jpeg' });
  });

  it('makes nothing where a page cannot be drawn or encoded', async () => {
    const choice = { pages: null, format: 'png', dpi: 72 } as const;
    expect(
      await makePagePictures(choice, depsOf({ engine: { drawPage: async () => null } })),
    ).toEqual({ ok: false });
    expect(await makePagePictures(choice, depsOf({ encode: async () => null }))).toEqual({
      ok: false,
    });
  });
});
