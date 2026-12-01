// A spreadsheet's Web Page download (docs/specs/029-sheets/files-and-print.md "Download", Web Page, D702): its pages
// written by @livedoc/plan-art, the gallery images they show read here and kept in the zip's resources folder by what
// their bytes are, one that cannot be read or is no picture left out and counted; then one zip.
import { writeZip } from '@livedoc/office-packages';
import { spreadsheetWebPage, WEB_PAGE_RESOURCES, webPagePictureIds } from '@livedoc/plan-art';
import type { Workbook } from '@livedoc/sheets';

const MAGIC: readonly [string, readonly (number | null)[]][] = [
  ['png', [0x89, 0x50, 0x4e, 0x47]],
  ['jpg', [0xff, 0xd8, 0xff]],
  ['gif', [0x47, 0x49, 0x46, 0x38]],
  // RIFF....WEBP
  ['webp', [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50]],
];

/** A picture's file extension by its first bytes, or null for bytes that are no picture a page shows. */
export function pictureExtension(bytes: Uint8Array): string | null {
  for (const [ext, magic] of MAGIC)
    if (magic.every((byte, at) => byte === null || bytes[at] === byte)) return ext;
  return null;
}

export type WebPageZip =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer>; readonly picturesLeftOut: number }
  | { readonly ok: false; readonly cells: number };

export async function webPageZip(input: {
  readonly wb: Workbook;
  /** The sheets it holds, in order. */
  readonly sheetIds: readonly string[];
  readonly font: string;
  /** A gallery image's bytes; none when it cannot be read. */
  readonly image: (imageId: string) => Promise<Uint8Array | undefined>;
  readonly when?: Date;
}): Promise<WebPageZip> {
  const { wb, sheetIds, font } = input;
  const ids = webPagePictureIds(wb, sheetIds, font);
  const read = await Promise.all(
    ids.map(async (id) => {
      try {
        const bytes = await input.image(id);
        const ext = bytes ? pictureExtension(bytes) : null;
        return bytes && ext ? { id, bytes, ext } : null;
      } catch {
        return null;
      }
    }),
  );
  const pictures = read.flatMap((picture, at) =>
    picture ? [{ ...picture, path: `${WEB_PAGE_RESOURCES}/picture-${at + 1}.${picture.ext}` }] : [],
  );
  const made = spreadsheetWebPage(wb, sheetIds, {
    font,
    pictures: new Map(pictures.map((picture) => [picture.id, picture.path])),
  });
  if (!made.ok) return made;
  const text = new TextEncoder();
  const bytes = writeZip(
    [
      ...made.files.map((file) => ({ name: file.path, data: text.encode(file.text) })),
      ...pictures.map((picture) => ({ name: picture.path, data: picture.bytes })),
    ],
    input.when,
  );
  return { ok: true, bytes, picturesLeftOut: ids.length - pictures.length };
}
