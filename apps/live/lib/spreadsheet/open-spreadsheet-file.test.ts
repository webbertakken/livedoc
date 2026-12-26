// docs/specs/029-sheets/files-and-print.md "Import", "A file sent in parts": File › Open reads the file by its bytes,
// makes the spreadsheet in its format, sends the rest in parts with their progress, and leaves nothing half-made;
// "The import report", "Import security": what it left behind waits for the spreadsheet; a file too large is refused.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { writeXlsx } from '@livedoc/sheets/files';
import { ApiError, apiCreateDocument, apiDeleteDocument } from '@/lib/api-client';
import { writeSheet } from '@/lib/api/sheets';
import { sendKept } from '@/lib/api/workbook-kept';
import { PACKAGE_MAX_BYTES } from '@livedoc/office-packages';
import { createBrowserImportImageSession } from '@/lib/import-images/browser';
import { keepImportReport } from '@/lib/office/import-report-handoff';
import { __setOfflineBackend } from '@/lib/offline/offline-store';
import { memBackend } from '@/lib/offline/offline-test-utils';
import { openingNotice, openSpreadsheetFile, spreadsheetNameFor } from './open-spreadsheet-file';

vi.mock('@/lib/api-client', async (real) => ({
  ...(await real<typeof import('@/lib/api-client')>()),
  apiCreateDocument: vi.fn(),
  apiDeleteDocument: vi.fn(),
}));
vi.mock('@/lib/api/sheets', () => ({ writeSheet: vi.fn() }));
vi.mock('@/lib/api/workbook-kept', () => ({ sendKept: vi.fn() }));
vi.mock('@/lib/office/import-report-handoff', () => ({ keepImportReport: vi.fn() }));
vi.mock('@/lib/import-images/browser', () => ({ createBrowserImportImageSession: vi.fn() }));

afterEach(() => vi.clearAllMocks());

function xlsxFile(name: string, rows: number): File {
  const cells = Array.from({ length: rows }, (_, r) => ({
    r,
    c: 0,
    value: { k: 'n' as const, v: r },
  }));
  const bytes = writeXlsx({ sheets: [{ name: 'Data', rows, cols: 1, cells }] }, '').data;
  return new File([bytes], name);
}

describe('openSpreadsheetFile', () => {
  it('makes an XLSX spreadsheet, then sends its other rows and cells with their progress', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    vi.mocked(writeSheet).mockResolvedValue({} as never);
    const progress: number[] = [];
    const opened = await openSpreadsheetFile('me', xlsxFile('Q3.xlsx', 1200), 'livedoc', (s) =>
      progress.push(s),
    );
    expect(opened).toMatchObject({ ok: true, format: 'xlsx' });
    const created = vi.mocked(apiCreateDocument).mock.calls[0]![1];
    expect(created).toMatchObject({ name: 'Q3', workbook: { format: 'xlsx', meaning: 'ooxml' } });
    expect(created.sheets![0]!.layout!.rows).toHaveLength(1000);
    expect(created.sheets![0]!.cells).toHaveLength(1000);
    expect(vi.mocked(writeSheet).mock.calls.map(([, , req]) => req.write.kind)).toEqual([
      'layout',
      'cells',
    ]);
    expect(vi.mocked(writeSheet).mock.calls.every(([, , req]) => req.unchecked)).toBe(true);
    expect(progress.at(-1)).toBe(1);
    // A file that left nothing behind opens without a report.
    expect(keepImportReport).not.toHaveBeenCalled();
    expect(progress[0]).toBeLessThan(1);
  });

  it('moves the half-made spreadsheet to the Bin when a part is refused', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    vi.mocked(writeSheet).mockRejectedValue(new ApiError('sheet write', 413, 'workbook_full'));
    vi.mocked(apiDeleteDocument).mockRejectedValue(new Error('offline'));
    const opened = await openSpreadsheetFile('me', xlsxFile('Big.xlsx', 1200), 'livedoc');
    expect(opened).toEqual({ ok: false, message: 'The file could not be opened. Try again.' });
    const id = vi.mocked(apiCreateDocument).mock.calls[0]![1].id;
    expect(apiDeleteDocument).toHaveBeenCalledWith('me', id);
  });

  it('refuses a file of no sheets, and opens one whose sheet is renamed', async () => {
    const none = new File([writeXlsx({ sheets: [] }, '').data], 'None.xlsx');
    expect(await openSpreadsheetFile('me', none, 'livedoc')).toEqual({
      ok: false,
      message: 'This file holds no sheets to open.',
    });
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    const blank = new File(
      [writeXlsx({ sheets: [{ name: '', rows: 0, cols: 0, cells: [] }] }, '').data],
      'B.xlsx',
    );
    expect(await openSpreadsheetFile('me', blank, 'livedoc')).toMatchObject({ ok: true });
    const created = vi.mocked(apiCreateDocument).mock.calls[0]![1];
    expect(created.sheets![0]!.title).toBe('Sheet1');
    expect(keepImportReport).toHaveBeenCalledWith(created.id, {
      name: 'B',
      lines: ['1 sheet name is changed to fit: “” becomes “Sheet1”'],
    });
  });

  it('refuses a file past the package’s budget before reading its bytes', async () => {
    const huge = new File(['x'], 'Huge.xlsx');
    Object.defineProperty(huge, 'size', { value: PACKAGE_MAX_BYTES + 1 });
    const read = vi.spyOn(huge, 'arrayBuffer');
    expect(await openSpreadsheetFile('me', huge, 'livedoc')).toEqual({
      ok: false,
      message: 'This file is too large to open.',
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('bins nothing when the create itself is refused, and says why a file is refused', async () => {
    vi.mocked(apiCreateDocument).mockRejectedValue(new Error('down'));
    expect(await openSpreadsheetFile('me', xlsxFile('A.xlsx', 1), 'livedoc')).toMatchObject({
      ok: false,
    });
    expect(apiDeleteDocument).not.toHaveBeenCalled();
    expect(
      await openSpreadsheetFile('me', new File([new Uint8Array([1, 2])], 'x.ods'), 'livedoc'),
    ).toEqual({
      ok: false,
      message: 'This file is damaged and could not be opened.',
    });
  });
});

// standard-mapping.md "Unknown content": what the file holds that the model does not is sent after its parts.
describe('a file’s kept content', () => {
  const CALC = '<calcPr calcId="191029"/>';
  const withKept = () =>
    new File(
      [
        writeXlsx(
          {
            sheets: [{ name: 'Data', rows: 1, cols: 1, cells: [] }],
            kept: {
              standard: 'ooxml',
              items: [{ place: 'workbook', xml: CALC, ns: {}, at: {} }],
              parts: [],
              relationships: [],
            },
          },
          '',
        ).data,
      ],
      'K.xlsx',
    );

  it('is sent after the create, its items as the file wrote them', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    vi.mocked(sendKept).mockResolvedValue(1);
    expect(await openSpreadsheetFile('me', withKept(), 'livedoc')).toMatchObject({ ok: true });
    // What the spreadsheet could not store is in the report.
    expect(vi.mocked(keepImportReport).mock.calls[0]![1]).toEqual({
      name: 'K',
      lines: ['1 thing the file holds could not be kept'],
    });
    const [scope, kept] = vi.mocked(sendKept).mock.calls[0]!;
    expect(scope).toMatchObject({ ownerId: 'me', shareCode: null });
    expect(kept.items.map((item) => item.xml)).toContain(CALC);
  });

  it('bins the half-made spreadsheet when it is refused, and is not sent for a file keeping nothing', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    vi.mocked(sendKept).mockRejectedValue(
      new ApiError('keep file content', 400, 'kept_item_invalid'),
    );
    vi.mocked(apiDeleteDocument).mockResolvedValue(undefined);
    expect(await openSpreadsheetFile('me', withKept(), 'livedoc')).toMatchObject({ ok: false });
    expect(apiDeleteDocument).toHaveBeenCalled();
    vi.mocked(sendKept).mockClear();
    expect(await openSpreadsheetFile('me', xlsxFile('Plain.xlsx', 1), 'livedoc')).toMatchObject({
      ok: true,
    });
    expect(sendKept).not.toHaveBeenCalled();
  });
});

describe('the words', () => {
  it('names the spreadsheet after the file and says how far it is sent', () => {
    expect(spreadsheetNameFor('Q3 budget.xlsx')).toBe('Q3 budget');
    expect(spreadsheetNameFor('.xlsx')).toBe('Untitled spreadsheet');
    expect(openingNotice('Q3', 0.456)).toBe('Opening “Q3”… 45%');
    expect(openingNotice('Q3', 2)).toBe('Opening “Q3”… 100%');
  });
});

// files-and-print.md "Import" (D117): a CSV or TSV opens as one sheet of a new spreadsheet, values read as typed.
describe('a CSV or TSV opened', () => {
  it.each([
    ['Prices.csv', 'Tea;3,50\nCake;=1+1\n', 'csv'],
    ['Prices.tsv', 'Tea\t3,50\nCake\t=1+1\n', 'tsv'],
    ['Prices.txt', 'Tea\t3,50\nCake\t=1+1\n', 'tsv'],
  ])(
    'makes %s one sheet named after it, in a new spreadsheet’s format',
    async (name, text, imported) => {
      vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
      const opened = await openSpreadsheetFile('me', new File([text], name), 'livedoc');
      expect(opened).toMatchObject({ ok: true, format: 'ods', imported });
      const created = vi.mocked(apiCreateDocument).mock.calls[0]![1];
      expect(created.workbook).toMatchObject({ format: 'ods' });
      expect(created.workbook?.meaning).toBeUndefined();
      const sheet = created.sheets![0]!;
      expect(sheet.title).toBe('Prices');
      expect(sheet.cells!.map((c) => c.i)).toEqual([
        { s: 'Tea' },
        { s: '3,50' },
        { s: 'Cake' },
        expect.objectContaining({ f: expect.anything() }),
      ]);
      expect(sendKept).not.toHaveBeenCalled();
    },
  );
});

// standard-mapping.md "Pictures in the file", "Stored on opening" (D628): a picture goes into the opener's gallery
// through the import image pipeline, loaded with the first picture, before the spreadsheet is made.
describe('a file’s pictures over the cells', () => {
  // A PNG's signature and header, 3 × 3 pixels: what a read takes a picture by.
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 3, 0, 0,
    0, 3, 8, 2,
  ]);
  const withPicture = () =>
    new File(
      [
        writeXlsx(
          {
            sheets: [
              {
                name: 'Data',
                rows: 2,
                cols: 2,
                cells: [],
                pictures: [
                  { imageId: 'a', at: { r: 0, c: 0, dx: 0, dy: 0 }, width: 30, height: 30 },
                ],
              },
            ],
            pictureBytes: new Map([['a', { data: png, type: 'image/png' }]]),
          },
          '',
        ).data,
      ],
      'P.xlsx',
    );

  it('stores each picture through the pipeline’s session for the opener, placing it', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    vi.mocked(writeSheet).mockResolvedValue({} as never);
    vi.mocked(sendKept).mockResolvedValue(0);
    const store = vi.fn(async () => ({
      ok: true as const,
      imageId: 'g1',
      width: 3,
      height: 3,
      kind: 'uploaded' as const,
    }));
    vi.mocked(createBrowserImportImageSession).mockReturnValue({ store });
    expect(await openSpreadsheetFile('me', withPicture(), 'livedoc')).toMatchObject({ ok: true });
    expect(createBrowserImportImageSession).toHaveBeenCalledWith({
      ownerId: 'me',
      documentId: null,
      offline: false,
    });
    expect(store).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(writeSheet).mock.calls)).toContain('"imageId":"g1"');
  });

  // offline-mode.md "What is made from a document": a spreadsheet in This Browser holds no pictures.
  it('leaves them out of a spreadsheet kept in this browser, and says so', async () => {
    __setOfflineBackend(memBackend());
    expect(await openSpreadsheetFile('me', withPicture(), 'browser')).toMatchObject({ ok: true });
    expect(createBrowserImportImageSession).not.toHaveBeenCalled();
    expect(apiCreateDocument).not.toHaveBeenCalled();
    expect(sendKept).not.toHaveBeenCalled();
    expect(vi.mocked(keepImportReport).mock.calls[0]![1].lines).toContain(
      '1 picture is left out, as a spreadsheet in This Browser holds none: Data',
    );
    __setOfflineBackend(null);
  });
});
