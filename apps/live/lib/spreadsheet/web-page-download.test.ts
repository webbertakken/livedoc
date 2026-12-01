// docs/specs/029-sheets/files-and-print.md "Download", Web Page (D702): the zip holds a page per sheet, the style
// sheet and the pictures the pages show by what their bytes are; a picture that cannot be read is left out.
import { describe, expect, it } from 'vitest';
import { ByteBudget, listZip, readZipEntry } from '@livedoc/office-packages';
import { emptySheet, Workbook, type SheetImage } from '@livedoc/sheets';
import { pictureExtension, webPageZip } from './web-page-download';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const rows = ['row0001', 'row0002'];
const cols = ['col0001', 'col0002'];
const image = (id: string, imageId: string): SheetImage => ({
  id,
  kind: 'image',
  at: { r: rows[0]!, c: cols[0]!, dx: 0, dy: 0 },
  width: 20,
  height: 20,
  imageId,
});

const book = () =>
  new Workbook({
    sheets: [
      emptySheet({
        id: 's1',
        tabId: 't1',
        title: 'Costs',
        layout: {
          rows,
          cols,
          objects: [image('i1', 'g1'), image('i2', 'gone'), image('i3', 'g3')],
        },
      }),
    ],
    locale: 'en-GB',
  });

async function entries(bytes: Uint8Array<ArrayBuffer>) {
  const listed = listZip(bytes);
  if (!listed.ok) throw new Error(listed.refusal);
  return Promise.all(
    listed.entries.map(async (entry) => {
      const read = await readZipEntry(bytes, entry, new ByteBudget(1_000_000));
      if (!read.ok) throw new Error(read.refusal);
      return { name: entry.name, bytes: read.bytes };
    }),
  );
}

describe('webPageZip', () => {
  it('zips the pages, the style sheet and each readable picture by its kind', async () => {
    const pictures: Record<string, Uint8Array> = { g1: PNG, g3: new Uint8Array([1, 2, 3]) };
    const made = await webPageZip({
      wb: book(),
      sheetIds: ['s1'],
      font: 'Arial',
      image: async (id) => {
        if (id === 'gone') throw new Error('404');
        return pictures[id];
      },
    });
    if (!made.ok) throw new Error('refused');
    expect(made.picturesLeftOut).toBe(2);
    const files = await entries(made.bytes);
    expect(files.map((f) => f.name)).toEqual([
      'Costs.html',
      'resources/sheet.css',
      'resources/picture-1.png',
    ]);
    const page = new TextDecoder().decode(files[0]!.bytes);
    expect(page.match(/<img class="object"/g)).toHaveLength(1);
    expect(page).toContain('src="resources/picture-1.png"');
    expect(files[2]!.bytes).toEqual(PNG);
  });
});

describe('pictureExtension', () => {
  it('names PNG, JPEG, GIF and WebP by their bytes, and nothing else', () => {
    expect(pictureExtension(PNG)).toBe('png');
    expect(pictureExtension(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(pictureExtension(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39]))).toBe('gif');
    expect(pictureExtension(WEBP)).toBe('webp');
    expect(pictureExtension(new TextEncoder().encode('<svg'))).toBeNull();
  });
});
