// docs/specs/029-sheets/plan-links.md "Starts and tours": a spreadsheet made from Plan is blank as New › Spreadsheet
// makes one, filled from a sheet template, or a dropped file opened as File › Open opens it; in the place asked for,
// else the person's default folder for a spreadsheet; a failure answered with words, never thrown.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creationIntentOf } from '@livedoc/api-schema';
import { apiCreateDocument } from '@/lib/api-client';
import { track } from '@/lib/telemetry';
import { openSpreadsheetFile } from './open-spreadsheet-file';
import { makeSpreadsheet } from './make-spreadsheet';
import { SPREADSHEET_MAKE_FAILED } from './spreadsheet-made';
import { trackSpreadsheetMade } from './spreadsheet-made';

vi.mock('@/lib/api-client', async (real) => ({
  ...(await real<typeof import('@/lib/api-client')>()),
  apiCreateDocument: vi.fn(),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('./open-spreadsheet-file', async (real) => ({
  ...(await real<typeof import('./open-spreadsheet-file')>()),
  openSpreadsheetFile: vi.fn(),
}));

afterEach(() => vi.clearAllMocks());

const created = () => vi.mocked(apiCreateDocument).mock.calls[0]![1];

describe('makeSpreadsheet', () => {
  it('makes a blank one as New › Spreadsheet does, in the default folder for a spreadsheet', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    const made = await makeSpreadsheet('me', {
      start: { kind: 'blank' },
      name: 'Launch',
      place: {},
      where: 'livedoc',
    });
    expect(made).toMatchObject({ ok: true, name: 'Launch', from: 'Blank' });
    const body = created();
    expect(body).toMatchObject({ name: 'Launch', tabs: [{ kind: 'sheet', name: 'Sheet1' }] });
    expect(body.id).toBe(made.ok && made.documentId);
    expect(body.sheets![0]!.layout!.rows).toHaveLength(1_000);
    expect(body.sheets![0]!.tabId).toBe(body.tabs![0]!.id);
    expect(body.intent).toEqual(creationIntentOf(body.tabs![0]));
    expect(body.folderId).toBeUndefined();
  });

  it('fills one from a sheet template, its chart a chart of the sheet, in the folder asked for', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    const made = await makeSpreadsheet('me', {
      start: { kind: 'template', template: 'budget' },
      name: 'Budget',
      place: { folderId: 'f1' },
      where: 'livedoc',
    });
    expect(made).toMatchObject({ ok: true, from: 'Template' });
    const body = created();
    expect(body).toMatchObject({ folderId: 'f1', tabs: [{ name: 'Budget' }] });
    expect(body.intent).toBeUndefined();
    const sheet = body.sheets![0]!;
    expect(sheet.cells!.length).toBeGreaterThan(10);
    expect(sheet.layout!.objects).toEqual([
      expect.objectContaining({ kind: 'chart', type: 'pie' }),
    ]);
  });

  it('cuts a long name to the api’s cap', async () => {
    vi.mocked(apiCreateDocument).mockResolvedValue({} as never);
    await makeSpreadsheet('me', {
      start: { kind: 'blank' },
      name: 'x'.repeat(100),
      place: {},
      where: 'livedoc',
    });
    expect(created().name).toHaveLength(80);
  });

  it('answers a refused create with words, never throwing', async () => {
    vi.mocked(apiCreateDocument).mockRejectedValue(new Error('offline'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      await makeSpreadsheet('me', {
        start: { kind: 'blank' },
        name: 'A',
        place: {},
        where: 'livedoc',
      }),
    ).toEqual({ ok: false, message: SPREADSHEET_MAKE_FAILED });
    expect(warn).toHaveBeenCalledWith('[sheets] spreadsheet.make_failed', expect.any(Object));
  });

  it('opens a dropped file as File › Open does, in the place asked for, with its refusal', async () => {
    const file = new File(['a,b\n1,2'], 'Q3 sales.csv');
    vi.mocked(openSpreadsheetFile).mockResolvedValueOnce({
      ok: true,
      documentId: 'd1',
      format: 'ods',
      imported: 'csv',
    });
    expect(
      await makeSpreadsheet('me', {
        start: { kind: 'file', file },
        name: 'x',
        place: { folderId: 'f' },
        where: 'livedoc',
      }),
    ).toEqual({ ok: true, documentId: 'd1', name: 'Q3 sales', from: 'Import', imported: 'csv' });
    expect(openSpreadsheetFile).toHaveBeenCalledWith('me', file, 'livedoc', undefined, {
      folderId: 'f',
    });
    vi.mocked(openSpreadsheetFile).mockResolvedValueOnce({ ok: false, message: 'Too big' });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      await makeSpreadsheet('me', {
        start: { kind: 'file', file },
        name: 'x',
        place: {},
        where: 'livedoc',
      }),
    ).toEqual({ ok: false, message: 'Too big' });
  });
});

describe('trackSpreadsheetMade', () => {
  it('counts how it was made, and a file’s format', () => {
    trackSpreadsheetMade({ ok: true, documentId: 'd', name: 'n', from: 'Template' });
    trackSpreadsheetMade({ ok: true, documentId: 'd', name: 'n', from: 'Import', imported: 'tsv' });
    expect(vi.mocked(track).mock.calls).toEqual([
      ['Spreadsheet', 'Created', 'Template'],
      ['Spreadsheet', 'Created', 'Import'],
      ['Spreadsheet', 'Imported', 'Tsv'],
    ]);
  });
});
