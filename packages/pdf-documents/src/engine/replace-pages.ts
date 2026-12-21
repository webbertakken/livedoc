// Replaced pages written into a file (docs/specs/035-pdf-documents/organising-pages.md "In the file": A replaced page):
// each page's content becomes one stream drawing the other page as a form of its own, that page's content and what it
// uses copied from the file's blob, shared by every page replaced from the same page; or the picture as an image, one
// a picture. Its resources are those alone, its annotations stay as they are, and its place in the structure goes. Run
// on the file the engine shows and on the file a bake writes alike, by page name, so both write the same.
import {
  PdfArray,
  PdfDict,
  PdfName,
  PdfNumber,
  PdfRef,
  PdfStream,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import { ContentFit, type Shown } from '../content-fit';
import { StampPictureBytes } from '../custom-stamp';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import type { PageContent } from '../page-content';
import type { PageName } from '../page-name';
import type { PageTurn } from '../page-reading';
import { copierFor, plainOf, type Copier } from './combine-pdfs';
import { inherited } from './inherited';

/** What writing the replaced pages did, counted for its fingerprint. */
export type PagesReplaced = {
  readonly count: number;
  /** The files and the pictures whose content was drawn. */
  readonly files: number;
  readonly pictures: number;
  /** Pages whose file or picture is not to hand, or holds no such page: shown and written as they were. */
  readonly lost: number;
};

/** The name the new content is drawn by, in the page's own resources. */
const DRAWN = 'LdR';

/** A drawable: its object, and the matrix that fits it to a page's box as shown. */
type Drawable = { readonly ref: PdfRef; readonly fit: (target: Shown) => PageMatrix };

const direct = (pdf: PDF, value: PdfObject | undefined): PdfObject | undefined =>
  value instanceof PdfRef ? (pdf.getObject(value) ?? undefined) : value;

/** A box as the file holds one, its corners in either order; null where it is none. */
function boxOf(pdf: PDF, value: PdfObject | undefined): Box | null {
  const read = direct(pdf, value);
  if (!(read instanceof PdfArray) || read.length !== 4) return null;
  const n = read.toArray().map((part) => {
    const number = direct(pdf, part);
    return number instanceof PdfNumber ? number.value : NaN;
  });
  if (!n.every(Number.isFinite)) return null;
  return [
    Math.min(n[0]!, n[2]!),
    Math.min(n[1]!, n[3]!),
    Math.max(n[0]!, n[2]!),
    Math.max(n[1]!, n[3]!),
  ];
}

/** A page as it is shown: its crop box cut to its sheet, and its turn, each inherited or not. */
function shownOf(pdf: PDF, page: PdfDict): Shown | null {
  const media = boxOf(pdf, inherited(pdf, page, 'MediaBox'));
  if (!media) return null;
  const crop = boxOf(pdf, inherited(pdf, page, 'CropBox')) ?? media;
  const box: Box = [
    Math.max(crop[0], media[0]),
    Math.max(crop[1], media[1]),
    Math.min(crop[2], media[2]),
    Math.min(crop[3], media[3]),
  ];
  if (box[2] <= box[0] || box[3] <= box[1]) return null;
  const rotate = direct(pdf, inherited(pdf, page, 'Rotate'));
  const quarter = rotate instanceof PdfNumber ? ((Math.round(rotate.value / 90) % 4) + 4) % 4 : 0;
  return { box, turn: (quarter * 90) as PageTurn };
}

/**
 * The other page as a form of the file `pdf`: its content streams as one, kept as they are where it has one and
 * joined where it has several; its resources and transparency group copied. Null where it cannot be shown.
 */
function formOf(plain: PDF, page: PdfDict, pdf: PDF, copier: Copier): Drawable | null {
  const shown = shownOf(plain, page);
  if (!shown) return null;
  const contents = direct(plain, page.get('Contents'));
  const streams = (contents instanceof PdfArray ? contents.toArray() : [contents]).flatMap(
    (part) => {
      const stream = direct(plain, part);
      return stream instanceof PdfStream ? [stream] : [];
    },
  );
  const form = new PdfDict();
  let data: Uint8Array;
  if (streams.length === 1) {
    // One stream: its bytes as they are, with how they are packed.
    data = streams[0]!.data;
    for (const key of ['Filter', 'DecodeParms']) {
      const value = streams[0]!.get(key);
      if (value !== undefined) form.set(key, copier.copyValue(value));
    }
  } else {
    // Several are one content (ISO 32000-2, 7.8.2): joined as they read, a line between each.
    const parts = streams.map((stream) => stream.getDecodedData());
    data = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let at = 0;
    for (const part of parts) {
      data.set(part, at);
      data[at + part.length] = 0x0a;
      at += part.length + 1;
    }
  }
  form.set('Type', PdfName.of('XObject'));
  form.set('Subtype', PdfName.of('Form'));
  form.set('BBox', new PdfArray(shown.box.map((n) => PdfNumber.of(n))));
  const resources = inherited(plain, page, 'Resources');
  form.set('Resources', resources === undefined ? new PdfDict() : copier.copyValue(resources));
  const group = page.get('Group');
  if (group !== undefined) form.set('Group', copier.copyValue(group));
  const ref = pdf.register(new PdfStream(form, data));
  return { ref, fit: (target) => ContentFit.matrix(shown, target) };
}

/** A matrix as `cm` takes it: each number short, the same in every reader. */
const operands = (matrix: PageMatrix): string =>
  matrix.map((n) => Number(n.toFixed(6)).toString()).join(' ');

/** The page's content made the drawable, fitted to `target`; its old resources and structure let go. */
function drawOnto(pdf: PDF, page: PdfDict, drawable: Drawable, target: Shown): void {
  const drawing = `q ${operands(drawable.fit(target))} cm /${DRAWN} Do Q\n`;
  page.set(
    'Contents',
    pdf.register(new PdfStream(new PdfDict(), new TextEncoder().encode(drawing))),
  );
  const xObjects = new PdfDict();
  xObjects.set(DRAWN, drawable.ref);
  const resources = new PdfDict();
  resources.set('XObject', xObjects);
  page.set('Resources', resources);
  page.delete('StructParents');
  page.delete('Thumb');
}

/**
 * Writes each replaced page's content into `pdf`, in page name order, the pages found by name in `refs`; the PDFs
 * and pictures they take read from `files` by key.
 */
export async function replacePages(
  pdf: PDF,
  refs: ReadonlyMap<PageName, PdfRef>,
  replaced: ReadonlyMap<PageName, PageContent>,
  files: ReadonlyMap<string, Uint8Array>,
): Promise<PagesReplaced> {
  const named = [...replaced]
    .filter(([name]) => refs.has(name))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  // Each page of a file, and each picture, made drawable once.
  const drawables = new Map<string, Drawable | null>();
  const filesDrawn = new Set<string>();
  const picturesDrawn = new Set<string>();
  const byFile = new Map<string, Set<number>>();
  for (const [, content] of named)
    if ('file' in content)
      byFile.set(content.file, (byFile.get(content.file) ?? new Set()).add(content.index));
  for (const [file, indexes] of byFile) {
    const bytes = files.get(file);
    const pages = [...indexes].sort((a, b) => a - b);
    const plain = bytes ? await plainOf({ bytes, pages, password: null, own: false }) : null;
    const copier = plain ? copierFor(plain, pdf) : null;
    const kept = plain?.getPages() ?? [];
    pages.forEach((index, at) => {
      const page = kept[at];
      const drawable = plain && copier && page ? formOf(plain, page.dict, pdf, copier) : null;
      drawables.set(`${file} ${index}`, drawable);
    });
  }
  let count = 0;
  let lost = 0;
  for (const [name, content] of named) {
    let drawable: Drawable | null | undefined;
    if ('file' in content) drawable = drawables.get(`${content.file} ${content.index}`);
    else {
      const { picture } = content;
      if (!drawables.has(picture.key)) {
        const bytes = files.get(picture.key);
        const fits = bytes && StampPictureBytes.fit(picture.type, bytes);
        const image = fits
          ? picture.type === 'jpeg'
            ? pdf.embedJpeg(bytes)
            : pdf.embedPng(bytes)
          : null;
        drawables.set(
          picture.key,
          image ? { ref: image.ref, fit: (target) => ContentFit.picture(picture, target) } : null,
        );
      }
      drawable = drawables.get(picture.key);
    }
    const page = direct(pdf, refs.get(name));
    if (!drawable || !(page instanceof PdfDict)) {
      lost += 1;
      continue;
    }
    drawOnto(pdf, page, drawable, content);
    if ('file' in content) filesDrawn.add(content.file);
    else picturesDrawn.add(content.picture.key);
    count += 1;
  }
  return { count, files: filesDrawn.size, pictures: picturesDrawn.size, lost };
}
