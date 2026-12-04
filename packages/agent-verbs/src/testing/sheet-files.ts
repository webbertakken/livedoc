// Spreadsheet files for the sheet suites, as LiveDoc writes them: one sheet holding a picture over its cells, or a
// comment thread on its first cell. Test-only.
import { emptyLayout, emptySheet, WorkbookRecord } from '@livedoc/sheets';
import { writeWorkbook, type IdThread } from '@livedoc/sheets/files';

// A PNG's signature and header, 3 × 3 pixels: what a read takes a picture by.
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 3, 0, 0, 0,
  3, 8, 2,
]);

/** An `.xlsx` of one sheet named `title`, with a picture over its cells or a thread on A1. */
export function spreadsheetFile(
  title: string,
  holds: 'picture' | 'thread',
): Uint8Array<ArrayBuffer> {
  let n = 7;
  const layout = emptyLayout(() => (n = (n * 16807) % 2147483647) / 2147483647, 2, 2);
  const at = { r: layout.rows[0]!, c: layout.cols[0]!, dx: 0, dy: 0 };
  const sheet = emptySheet({
    id: 'sheetOne1',
    tabId: 't1',
    title,
    layout:
      holds === 'picture'
        ? {
            ...layout,
            objects: [{ id: 'i1', kind: 'image', at, width: 30, height: 30, imageId: 'a' }],
          }
        : layout,
  });
  const record = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' });
  const pictures = new Map([['a', { data: PNG, type: 'image/png' as const }]]);
  const thread: IdThread = {
    anchor: { r1: at.r, c1: at.c, r2: at.r, c2: at.c },
    resolved: false,
    comments: [{ text: 'Check this', at: 0, author: 'Ada' }],
  };
  const data =
    holds === 'picture'
      ? writeWorkbook([sheet], record, title, 'xlsx', undefined, pictures).data
      : writeWorkbook(
          [sheet],
          record,
          title,
          'xlsx',
          undefined,
          undefined,
          new Map([[sheet.id, [thread]]]),
        ).data;
  return new Uint8Array(data);
}
