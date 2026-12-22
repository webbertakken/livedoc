// Pictures a page shows only in part (docs/specs/035-pdf-documents/redaction-and-protection.md "Cutting a picture to what
// shows"), each made of samples a test can tell apart.
import { PDF, PdfDict, PdfRef, PdfStream } from '@libpdf/core';
import { rawPdf } from './fixtures';

const stream = (dict: string, content: string) =>
  `<< ${dict} /Length ${content.length} >>\nstream\n${content}\nendstream`;

const hex = (bytes: readonly number[]) =>
  `${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}>`;

/** An 8 by 8 picture in RGB, no two pixels the same: red its column, green its row, times 30. */
export const RAMP = Array.from({ length: 64 }, (_, at) => [
  (at % 8) * 30 + 1,
  Math.floor(at / 8) * 30 + 1,
  7,
]).flat();

const rgb = (extra = '') =>
  `/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode ${extra}`;

/** The picture `Pic` a page draws, by its dictionary and its content. */
export type HeldPicture = { readonly dict: string; readonly content: string };

export const RAMP_PICTURE: HeldPicture = { dict: rgb(), content: hex(RAMP) };

/** A 16 by 8 stencil of two blocks packed by a fax's group 4, as ImageMagick writes it. */
export const FAX_STENCIL: HeldPicture = {
  dict: '/Type /XObject /Subtype /Image /ImageMask true /Width 16 /Height 8 /BitsPerComponent 1 /Filter [/ASCIIHexDecode /CCITTFaxDecode] /DecodeParms [null << /K -1 /Columns 16 /Rows 8 >>]',
  content: '26a0bcf7e5dfffffe38c004004>',
};

/**
 * A page of 100 by 100 points for each of `pages`, its content and its crop box, drawing the picture `Pic` (object 4),
 * the form `Form` (object 5), whose own content is `form`, and `names` of `more` objects numbered from 6.
 */
export function croppedPicturesPdf(
  pages: readonly { readonly content: string; readonly crop?: string; readonly rest?: string }[],
  picture: HeldPicture = RAMP_PICTURE,
  {
    form = '/Pic Do',
    more = [],
    names = '',
  }: { readonly form?: string; readonly more?: readonly string[]; readonly names?: string } = {},
): Uint8Array<ArrayBuffer> {
  const first = 6 + more.length;
  const resources = `/Resources << /XObject << /Pic 4 0 R /Form 5 0 R ${names} >> >>`;
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, at) => `${first + at * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< >>',
    stream(picture.dict, picture.content),
    stream(
      '/Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << /XObject << /Pic 4 0 R >> >>',
      form,
    ),
    ...more,
    ...pages.flatMap(({ content, crop = '0 0 100 100', rest = '' }, at) => [
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /CropBox [${crop}] ${resources} /Contents ${first + at * 2 + 1} 0 R ${rest} >>`,
      stream('', content),
    ]),
  ]);
}

/** A 32 by 16 JPEG, its left half red (#cc3322) and its right half blue (#2233cc), as ImageMagick writes it. */
export const RED_BLUE_JPEG: HeldPicture = {
  dict: '/Type /XObject /Subtype /Image /Width 32 /Height 16 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode]',
  content:
    'ffd8ffe000104a46494600010100000000000000ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffdb00430103040405040509050509140d0b0d1414141414141414141414141414141414141414141414141414141414141414141414141414141414141414141414141414ffc00011080010002003011100021101031101ffc4001500010100000000000000000000000000000007ffc40014100100000000000000000000000000000000ffc40017010101010100000000000000000000000000090708ffc40014110100000000000000000000000000000000ffda000c03010002110311003f0093b24768009529727b80aaa68a84009529727b80ffd9>',
};

/** The pictures the file still reaches, by their dictionaries, masks among them. */
export async function pictureStreamsOf(bytes: Uint8Array): Promise<PdfStream[]> {
  const pdf = await PDF.load(bytes.slice());
  const out = new Map<string, PdfStream>();
  const visit = (value: unknown, depth = 0): void => {
    if (depth > 12) return;
    if (value instanceof PdfRef) {
      const body = pdf.getObject(value);
      const key = String(value.objectNumber);
      if (body instanceof PdfStream && body.getName('Subtype')?.value === 'Image') {
        if (out.has(key)) return;
        out.set(key, body);
      }
      visit(body, depth + 1);
    } else if (value instanceof PdfDict)
      for (const [key, each] of value) if (key.value !== 'Parent') visit(each, depth + 1);
  };
  for (const page of pdf.getPages()) visit(page.getResources());
  return [...out.values()];
}
