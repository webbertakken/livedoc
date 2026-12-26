// docs/specs/006-document/offline-mode.md "What is made from a document": what is made while a document is open is stored
// where the open one is, a guest's file in this browser wherever it is opened from, and nothing of it travels unless its
// maker is told LiveDoc outright. The openers run whole here, over a `fetch` that only writes down.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextDocumentState } from '@livedoc/text-documents';
import { workbookSheetLayout, WorkbookRecord, type Sheet, type SheetsCtx } from '@livedoc/sheets';
import { writeXlsx } from '@livedoc/sheets/files';
import { publishSignInAvailability, resetAuthConfigForTests } from '@/lib/auth-config';
import {
  __setOfflineBackend,
  offlineGetRecord,
  offlineListDocuments,
  offlinePutRecord,
} from '@/lib/offline/offline-store';
import { memBackend, testRecord } from '@/lib/offline/offline-test-utils';
import type { SaveLocationId } from '@/lib/save-locations';
import { copySheetTo } from '@/lib/spreadsheet/copy-sheet-to';
import { makeSpreadsheet } from '@/lib/spreadsheet/make-spreadsheet';
import { openSpreadsheetFile } from '@/lib/spreadsheet/open-spreadsheet-file';
import { openTextDocumentFile } from '@/lib/text-document/open-text-document-file';
import { makeDocument } from './make-document';
import {
  saveLocationBeside,
  saveLocationOfNew,
  saveLocationOfNewFrom,
} from './new-document-location';

const GUEST = '0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a';
const ACCOUNT = 'acct_abcdefghijklmnopqrstuvwx';
const MARK = 'Salary of Johanna Voorbeeld';

const sent: string[] = [];

beforeEach(() => {
  sent.length = 0;
  __setOfflineBackend(memBackend());
  publishSignInAvailability(true);
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(`${init?.method ?? 'GET'} ${input instanceof Request ? input.url : String(input)}`);
    return Promise.resolve(Response.json({ document: { id: 'made' }, sheet: {}, rev: 1 }));
  });
});
afterEach(() => {
  __setOfflineBackend(null);
  resetAuthConfigForTests();
  vi.unstubAllGlobals();
});

describe('where something made is stored', () => {
  it('is this browser from a document there, whoever they are', async () => {
    await offlinePutRecord(testRecord({ id: 'here' }));
    expect(await saveLocationOfNewFrom(GUEST, 'here')).toBe('browser');
    expect(await saveLocationOfNewFrom(ACCOUNT, 'here')).toBe('browser');
    expect(await saveLocationBeside('here')).toBe('browser');
  });

  it('is LiveDoc from a document there, but a guest’s own file stays in this browser', async () => {
    expect(await saveLocationOfNewFrom(ACCOUNT, 'cloud')).toBe('livedoc');
    expect(await saveLocationOfNewFrom(GUEST, 'cloud')).toBe('browser');
    expect(await saveLocationBeside('cloud')).toBe('livedoc');
  });

  it('is LiveDoc for everyone where no sign-in is offered, but for a document in this browser', () => {
    publishSignInAvailability(false);
    expect(saveLocationOfNew(GUEST, false)).toBe('livedoc');
    expect(saveLocationOfNew(GUEST, true)).toBe('browser');
  });

  it('is this browser for a guest while the host has not said whether it offers sign-in', () => {
    resetAuthConfigForTests();
    expect(saveLocationOfNew(GUEST, false)).toBe('browser');
    expect(saveLocationOfNew(ACCOUNT, false)).toBe('livedoc');
  });
});

describe('a file opened into This Browser', () => {
  it('reads a text document’s file here, whole, and sends nothing', async () => {
    const file = new File([`# Offer\n\n${MARK}`], 'contract.md');
    const opened = await openTextDocumentFile(GUEST, file, 'browser');
    expect(sent).toEqual([]);
    const rec = await offlineGetRecord(opened.ok ? opened.documentId : '');
    expect(rec).toMatchObject({ name: 'contract', tabs: [{ kind: 'text-document' }] });
    const read = TextDocumentState.document(
      TextDocumentState.load([rec!.textDocuments![0]!.state]),
      'odf',
    );
    expect(JSON.stringify(read.body)).toContain(MARK);
  });

  it('refuses a damaged file in the words the api’s refusal is said in, and makes nothing', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'contract.docx');
    const opened = await openTextDocumentFile(GUEST, file, 'browser');
    expect(opened).toEqual({ ok: false, message: expect.stringMatching(/file/) as string });
    expect(opened).not.toMatchObject({ message: 'The file could not be opened. Try again.' });
    expect(await offlineListDocuments()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('reads a spreadsheet’s file here, past the first part too, and sends nothing', async () => {
    const rows = Array.from({ length: 1200 }, (_, r) => `${MARK} ${r},${r}`).join('\n');
    const opened = await openSpreadsheetFile(GUEST, new File([rows], 'salaries.csv'), 'browser');
    expect(sent).toEqual([]);
    const rec = await offlineGetRecord(opened.ok ? opened.documentId : '');
    expect(rec!.tabs).toMatchObject([{ kind: 'sheet' }]);
    expect(rec!.sheets![0]!.cells).toHaveLength(2400);
  });

  it('keeps what a file holds that the model does not on the record', async () => {
    const bytes = writeXlsx(
      {
        sheets: [
          { name: 'Data', rows: 1, cols: 1, cells: [{ r: 0, c: 0, value: { k: 'n', v: 1 } }] },
        ],
      },
      '',
    ).data;
    const opened = await openSpreadsheetFile(GUEST, new File([bytes], 'q.xlsx'), 'browser');
    const rec = await offlineGetRecord(opened.ok ? opened.documentId : '');
    expect(rec!.workbook).toMatchObject({ format: 'xlsx' });
    expect(sent).toEqual([]);
  });
});

describe('what is made of a document’s own content', () => {
  it('copies a sheet and starts a spreadsheet in this browser with no request', async () => {
    const layout = workbookSheetLayout();
    const sheet = { id: 'sheetA', title: 'Costs', layout, cells: new Map() } as unknown as Sheet;
    const record = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' });
    const copied = await copySheetTo(
      GUEST,
      { sheet, ctx: {} as SheetsCtx, record },
      { kind: 'new' },
      'browser',
      () => {},
    );
    const made = await makeSpreadsheet(GUEST, {
      start: { kind: 'blank' },
      name: MARK,
      place: { folderId: 'f' },
      where: 'browser',
    });
    expect([copied.ok, made.ok]).toEqual([true, true]);
    expect((await offlineListDocuments()).map((d) => d.name).sort()).toEqual([
      MARK,
      'Untitled spreadsheet',
    ]);
    expect(sent).toEqual([]);
  });
});

describe('makeDocument', () => {
  it('sends a document only when told LiveDoc, filed as asked', async () => {
    await makeDocument(ACCOUNT, { id: 'd1', name: 'Doc', folderId: 'f1' }, 'livedoc');
    expect(sent).toEqual([expect.stringMatching(/^POST .*\/documents$/)]);
    expect(await offlineGetRecord('d1')).toBeNull();
  });

  it('keeps it here when the location went missing on the way', async () => {
    await makeDocument(GUEST, { id: 'd2', name: 'Doc' }, undefined as unknown as SaveLocationId);
    expect(sent).toEqual([]);
    expect(await offlineGetRecord('d2')).toMatchObject({ name: 'Doc', tabs: [] });
  });
});
