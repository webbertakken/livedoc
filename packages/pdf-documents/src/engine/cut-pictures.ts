// Pictures cut to what shows, in the file (docs/specs/035-pdf-documents/redaction-and-protection.md "Cutting a picture
// to what shows"): each picture the pages show only in part has the rest taken out of its own bytes, its soft mask's
// and its stencil mask's. Plain samples are changed as they are held; any other picture is decoded by the reader, drawn
// alone on a page of a copy made for it, and written again. A picture that cannot be cut leaves the file unwritten.
import { PdfArray, PdfDict, PdfName, PdfNumber, PdfRef, PdfStream, type PDF } from '@libpdf/core';
import type { PdfEngineLog } from '../engine-contract';
import { PDF_PICTURE_CUT_JPEG_QUALITY, PDF_PICTURE_CUT_MAX_PIXELS } from '../limits';
import { PictureSamples } from '../picture-samples';
import { deflated } from './deflated';
import { noteDrawn, writtenAlike, type PagesDrawn } from './drawn-alike';
import {
  filtersOf,
  isPartly,
  numberOf,
  picturesOf,
  put,
  samplesOf,
  sizeOf,
  type Follow,
  type Part,
} from './picture-streams';
import type { Pdfium } from './reader';
import { keepDrawing } from './kept-drawing';
import { PagesRead } from './pages-read';
import { withReaderFile } from './reader-file';
import { pixelsOf } from './read-pictures';
import { coloursOf, oneBit, rgbaOf, type JpegEncode } from './reduce-pictures';
import { liftInline, partlyShown, type PartlyShown, type PartlyShownRead } from './shown-pictures';
import { openWriter } from './writer';

/**
 * Why a picture was not cut: not read, not decoded, too many pixels, see-through in a way a rewrite would lose, or the
 * file not written.
 */
export type CutRefusal = 'unread' | 'undecoded' | 'too-large' | 'see-through' | 'unwritten';

/** The file as the writer holds it with its pictures cut, and how many were; or why one could not be. */
export type PicturesCut =
  | { readonly ok: true; readonly pdf: PDF; readonly count: number }
  | { readonly ok: false; readonly why: CutRefusal };

/**
 * The entry a picture cut carries: the box of it kept, in its own unit square, left, bottom, right, top. What is
 * outside it says nothing any more, so a later search passes it over until less of the picture shows.
 */
export const PICTURE_CUT_KEY = 'LDCut';

// The filters a photograph is packed with some of it lost: what is decoded from them is packed so again.
const PHOTO_FILTERS = new Set(['DCTDecode', 'JPXDecode']);

/** Whether the picture was cut before to no more than what shows of it now. */
function wasCut({ stream, shown }: Part): boolean {
  const box = stream.getArray(PICTURE_CUT_KEY)?.toArray() ?? [];
  const cut = box.flatMap((side) => (side instanceof PdfNumber ? [side.value] : []));
  if (cut.length !== 4) return false;
  const [width, height] = sizeOf(stream);
  const kept = PictureSamples.kept(shown, width, height);
  const [left, bottom, right, top] = cut as [number, number, number, number];
  if (right <= left || top <= bottom) return true;
  // Half a pixel either way: the box is written in fractions of the picture.
  return (
    kept !== null &&
    left * width >= kept.x0 - 0.5 &&
    right * width <= kept.x1 + 0.5 &&
    (1 - top) * height >= kept.y0 - 0.5 &&
    (1 - bottom) * height <= kept.y1 + 0.5
  );
}

/** Names on a picture the box of it that is kept. */
function nameCut({ stream, shown }: Part): void {
  const [width, height] = sizeOf(stream);
  const kept = PictureSamples.kept(shown, width, height) ?? {
    x0: 0,
    x1: 0,
    y0: height,
    y1: height,
  };
  const box = [kept.x0 / width, 1 - kept.y1 / height, kept.x1 / width, 1 - kept.y0 / height];
  stream.set(
    PICTURE_CUT_KEY,
    new PdfArray(box.map((side) => PdfNumber.of(Number(side.toFixed(5))))),
  );
}

/**
 * The pictures of `partly` that hold more than shows: drawn nowhere but on the pages, and not cut to it already. One
 * whose bytes no object of the file holds is drawn from within a page's content, and holds more too.
 */
export function holdingMore(
  pdf: PDF,
  { pictures: partly }: PartlyShownRead,
): ReadonlyMap<string, PartlyShown> {
  if (partly.size === 0) return partly;
  const pictures = picturesOf(pdf, new Set(partly.keys()));
  return new Map(
    [...partly].filter(([key, { shown }]) => {
      const parts = pictures.get(key);
      return !parts || parts.some((part) => !wasCut({ ...part, shown }));
    }),
  );
}

/** A picture and its masks, each to be cut; a mask as a copy of the picture's own, since others may use it too. */
function withMasks(pdf: PDF, picture: Part, follow: Follow): Part[] {
  const { stream, shown } = picture;
  const masks = (['SMask', 'Mask'] as const).flatMap((key): Part[] => {
    const ref = stream.get(key);
    const body = follow(ref);
    if (!(ref instanceof PdfRef && body instanceof PdfStream)) return [];
    if (!isPartly({ ref, stream: body, shown })) return [];
    const own = new PdfStream(body, body.data);
    stream.set(key, pdf.register(own));
    return [{ ref, stream: own, shown }];
  });
  return [picture, ...masks];
}

/** Each stream's pixels as the reader decodes them, RGBA: drawn alone, on a page added to a copy; null for one not. */
async function decoded(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  parts: readonly Part[],
): Promise<(ReturnType<typeof pixelsOf> | null)[]> {
  const copy = await openWriter(bytes, password);
  if (!copy) return parts.map(() => null);
  const page = copy.addPage({ width: 1, height: 1 });
  page.dict.set(
    'Resources',
    PdfDict.of({
      XObject: PdfDict.of(Object.fromEntries(parts.map(({ ref }, at) => [`D${at}`, ref]))),
    }),
  );
  const drawn = parts.map((_, at) => `/D${at} Do`).join('\n');
  page.dict.set('Contents', copy.register(PdfStream.fromDict({}, new TextEncoder().encode(drawn))));
  const saved = await copy.save();
  return (
    withReaderFile(pdfium, saved, password, (file) =>
      file.withPage(file.count - 1, (last) =>
        parts.map((_, at) => {
          const object = pdfium.FPDFPage_GetObject(last, at);
          return object ? pixelsOf(file, object) : null;
        }),
      ),
    ) ?? parts.map(() => null)
  );
}

/** Whether decoding the picture loses how it is seen through: a colour of its own as its mask, or its own alpha. */
const seenThrough = (stream: PdfStream, follow: Follow): boolean =>
  follow(stream.get('Mask')) instanceof PdfArray || numberOf(stream, 'SMaskInData') > 0;

/** Writes a decoded picture, or mask, back into its stream, cut. */
async function putDecoded(
  { stream, shown }: Part,
  pixels: { readonly width: number; readonly height: number; readonly pixels: Uint8Array },
  follow: Follow,
  jpeg: JpegEncode | null,
): Promise<void> {
  const { width, height } = pixels;
  const photo = filtersOf(stream, follow).some((name) => PHOTO_FILTERS.has(name));
  const stencil = stream.getBool('ImageMask')?.value === true;
  const single = stencil || numberOf(stream, 'BitsPerComponent') === 1;
  const colours = coloursOf(pixels.pixels, width, height);
  const kept = PictureSamples.kept(shown, width, height);
  const data = PictureSamples.cut({ ...colours, bits: 8 * colours.channels }, kept);
  const cut = { ...colours, data };
  // What the reader hands over has the picture's own decoding done, and is as wide as it says.
  stream.delete('Decode');
  stream.set('Width', PdfNumber.of(width));
  stream.set('Height', PdfNumber.of(height));
  if (stencil) return put(stream, await deflated(oneBit(cut, true)), 'FlateDecode');
  stream.set('ColorSpace', PdfName.of(cut.channels === 1 ? 'DeviceGray' : 'DeviceRGB'));
  if (single && cut.channels === 1) return put(stream, await deflated(oneBit(cut)), 'FlateDecode');
  stream.set('BitsPerComponent', PdfNumber.of(8));
  const packed =
    photo && jpeg ? await jpeg(rgbaOf(cut), width, height, PDF_PICTURE_CUT_JPEG_QUALITY) : null;
  if (!packed) return put(stream, await deflated(cut.data), 'FlateDecode');
  stream.set('ColorSpace', PdfName.of('DeviceRGB'));
  put(stream, packed, 'DCTDecode');
}

/** A file whose pictures are to be cut: its bytes, as the writer opens them, and the pictures that hold more. */
type Opened = {
  readonly pdf: PDF;
  readonly bytes: Uint8Array;
  readonly partly: ReadonlyMap<string, PartlyShown>;
};

async function opened(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  log: PdfEngineLog,
): Promise<Opened | null> {
  const pdf = await openWriter(bytes, password);
  const { next } = new PagesRead(log, 'pictures');
  const read = withReaderFile(pdfium, bytes, password, (file) => partlyShown(file, next));
  return pdf && read && read.unread === 0 ? { pdf, bytes, partly: holdingMore(pdf, read) } : null;
}

/**
 * `bytes` with the pictures drawn at `places` from within the pages' content made objects; null where one was not, or a
 * page would no longer draw what it did.
 */
async function lifted(
  pdfium: Pdfium,
  { bytes, partly }: Opened,
  password: string | null,
  log: PdfEngineLog,
): Promise<Uint8Array | null> {
  const places = [...partly.values()].flatMap((picture) => picture.places);
  const pages = new Set(places.map(({ page }) => page));
  // saving.md "A page written anew": what the page draws beside its pictures stays as it is.
  const kept = await keepDrawing(bytes as Uint8Array<ArrayBuffer>, {
    password,
    anew: (index) => pages.has(index),
  });
  const written = writtenAlike(pdfium, password, log, () =>
    withReaderFile(pdfium, kept.bytes, password, (reader) => {
      const drawn: PagesDrawn = new Map();
      const isLifted = liftInline(reader, places, (index, page) =>
        noteDrawn(drawn, reader, index, page),
      );
      return isLifted ? { bytes: reader.writtenWhole(), drawn } : null;
    }),
  );
  return written && written !== 'lost' ? kept.restored(written) : null;
}

/**
 * `bytes` as the writer holds it with every picture that shows only in part cut to what shows; or why one could not
 * be, nothing then being written. The file cut is read again: a picture still holding more is drawn from within a
 * page's content, and is made an object of the file's own and cut, once.
 */
export async function openCut(
  pdfium: Pdfium,
  bytes: Uint8Array,
  password: string | null,
  jpeg: JpegEncode | null,
  log: PdfEngineLog = () => {},
): Promise<PicturesCut> {
  const first = await opened(pdfium, bytes, password, log);
  if (!first) return { ok: false, why: 'unread' };
  if (first.partly.size === 0) return { ok: true, pdf: first.pdf, count: 0 };
  const cut = await cutPictures(pdfium, first, password, jpeg);
  if (!cut.ok) return cut;
  const second = await opened(pdfium, cut.bytes, password, log);
  if (!second) return { ok: false, why: 'unread' };
  if (second.partly.size === 0) return { ok: true, pdf: second.pdf, count: cut.count };
  const own = await lifted(pdfium, second, password, log);
  const third = own && (await opened(pdfium, own, password, log));
  if (!third) return { ok: false, why: 'unread' };
  const again = await cutPictures(pdfium, third, password, jpeg);
  if (!again.ok) return again;
  const last = await opened(pdfium, again.bytes, password, log);
  if (!last || last.partly.size > 0) return { ok: false, why: 'unread' };
  return { ok: true, pdf: last.pdf, count: cut.count + again.count };
}

/** The file with its pictures cut, and how many the file's objects held; or why one could not be. */
type CutWritten =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly count: number }
  | Extract<PicturesCut, { ok: false }>;

/** Cuts each picture of `partly` that an object of the file holds to what shows of it, and writes the file whole. */
async function cutPictures(
  pdfium: Pdfium,
  { pdf, bytes, partly }: Opened,
  password: string | null,
  jpeg: JpegEncode | null,
): Promise<CutWritten> {
  const follow: Follow = (value) => (value instanceof PdfRef ? pdf.getObject(value) : value);
  const pictures = picturesOf(pdf, new Set(partly.keys()));
  const cut = [...partly].flatMap(([key, { shown }]) =>
    (pictures.get(key) ?? []).map((part) => ({ ...part, shown })),
  );
  const parts = cut.flatMap((part) => withMasks(pdf, part, follow));
  const plain = parts
    .filter(isPartly)
    .map((part) => ({ part, samples: samplesOf(part.stream, follow) }));
  const toDecode = plain.filter(({ samples }) => !samples).map(({ part }) => part);
  if (toDecode.some(({ stream }) => seenThrough(stream, follow)))
    return { ok: false, why: 'see-through' };
  if (
    toDecode.some(({ stream }) => {
      const [width, height] = sizeOf(stream);
      return width * height > PDF_PICTURE_CUT_MAX_PIXELS;
    })
  )
    return { ok: false, why: 'too-large' };
  const read = toDecode.length > 0 ? await decoded(pdfium, bytes, password, toDecode) : [];
  const readable = read.flatMap((each) => (each?.type === 'rgba' ? [each] : []));
  if (readable.length < toDecode.length) return { ok: false, why: 'undecoded' };
  for (const { part, samples } of plain)
    if (samples) {
      const kept = PictureSamples.kept(part.shown, samples.width, samples.height);
      put(part.stream, await deflated(PictureSamples.cut(samples, kept)), 'FlateDecode');
    }
  for (const [at, part] of toDecode.entries()) await putDecoded(part, readable[at]!, follow, jpeg);
  for (const part of cut) nameCut(part);
  try {
    return { ok: true, bytes: await pdf.save(), count: cut.length };
  } catch {
    return { ok: false, why: 'unwritten' };
  }
}
