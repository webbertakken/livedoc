// File > Download > Pages as pictures (docs/specs/035-pdf-documents/files-print-and-sync.md "Pages as pictures"): the
// pages chosen drawn as they read on light paper, each with every live mark over it as the surface draws them, as PNG
// or JPEG at the resolution asked; a page past PDF_PICTURE_MAX_PIXELS is drawn smaller, its shape kept. One page is one
// file named as the document; several are one zip of `<name> page <n>`, by each page's number in the document. The
// browser's canvas encodes the pictures (pdf-thumbnail-canvas.ts), so that half is proven in a browser.
import { downloadFileName, writeZip } from '@livedoc/office-packages';
import {
  PDF_PICTURE_JPEG_QUALITY,
  PDF_PICTURE_MAX_DPI,
  PDF_PICTURE_MAX_PIXELS,
  PDF_PICTURE_MIN_DPI,
  type Mark,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { UNTITLED_PDF } from './open-pdf-file';
import type { PdfThumbnailPicture } from './pdf-thumbnail';

/** A picture's format, as a person chooses it. */
export type PictureFormat = 'png' | 'jpeg';

/** What a person chose: the pages by index (null for all), the format, and the resolution in dots an inch. */
export type PicturesChoice = {
  readonly pages: readonly number[] | null;
  readonly format: PictureFormat;
  readonly dpi: number;
};

/** The media type a format is encoded as. */
export type PictureType = 'image/png' | 'image/jpeg';

const FORMATS: Readonly<Record<PictureFormat, { type: PictureType; extension: string }>> = {
  png: { type: 'image/png', extension: 'png' },
  jpeg: { type: 'image/jpeg', extension: 'jpg' },
};

const POINTS_AN_INCH = 72;

export type PagePicturesDeps = {
  engine: Pick<PdfEngine, 'drawPage'>;
  pages: readonly PageInfo[];
  /** The live marks on a page. */
  marksOn: (page: PageInfo) => readonly Mark[];
  documentName: string;
  /** A page and its marks encoded as the type asks (pdf-thumbnail-canvas.ts). */
  encode: (
    picture: PdfThumbnailPicture,
    quality: number,
    type: PictureType,
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
};

export type PagePicturesMade =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly type: PictureType | 'application/zip';
      readonly bytes: Uint8Array<ArrayBuffer>;
    }
  | { readonly ok: false };

/** Whether a resolution is one Pages as pictures takes: a whole number from 72 to PDF_PICTURE_MAX_DPI. */
export const pictureDpiTaken = (dpi: number): boolean =>
  Number.isInteger(dpi) && dpi >= PDF_PICTURE_MIN_DPI && dpi <= PDF_PICTURE_MAX_DPI;

/** The scale a page is drawn at for a resolution (1 is 72 dpi), lowered to keep it within PDF_PICTURE_MAX_PIXELS. */
export const pictureScale = (page: Pick<PageInfo, 'width' | 'height'>, dpi: number): number =>
  Math.min(dpi / POINTS_AN_INCH, Math.sqrt(PDF_PICTURE_MAX_PIXELS / (page.width * page.height)));

/** The document's name as a file's name, without its extension. */
const baseNameOf = (documentName: string): string =>
  downloadFileName(documentName, 'x', UNTITLED_PDF).slice(0, -'.x'.length);

export async function makePagePictures(
  choice: PicturesChoice,
  deps: PagePicturesDeps,
): Promise<PagePicturesMade> {
  const { type, extension } = FORMATS[choice.format];
  const chosen = choice.pages ?? deps.pages.map((_, index) => index);
  const base = baseNameOf(deps.documentName);
  const pictures: { name: string; data: Uint8Array<ArrayBuffer> }[] = [];
  for (const index of chosen) {
    const page = deps.pages[index]!;
    const bitmap = await deps.engine.drawPage(index, pictureScale(page, choice.dpi));
    const data = bitmap
      ? await deps.encode(
          { bitmap, marks: deps.marksOn(page), page },
          PDF_PICTURE_JPEG_QUALITY,
          type,
        )
      : null;
    if (!data) return { ok: false };
    pictures.push({ name: `${base} page ${index + 1}.${extension}`, data });
  }
  const [only] = pictures;
  if (only && pictures.length === 1)
    return { ok: true, fileName: `${base}.${extension}`, type, bytes: only.data };
  return { ok: true, fileName: `${base}.zip`, type: 'application/zip', bytes: writeZip(pictures) };
}
