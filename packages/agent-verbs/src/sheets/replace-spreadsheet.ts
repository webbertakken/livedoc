// A spreadsheet's sheets replaced by a file's (docs/specs/027-repositories/native-files.md "A spreadsheet", only the
// file moved): File › Import's Replace Spreadsheet (files-and-print.md "Import", D592) over the agents' api client.
// The file is read as File › Open reads it, its pictures stored in the caller's gallery, its sheets put in through the
// workbook's own doors in place of every sheet (the shared flow, `importSheets`), the workbook converted to the file's
// standard, and each sheet's comment threads posted once its cells are there. A spreadsheet that moved past `baseRev`
// is refused as stale before anything changes.
import { ApiError, type ApiClient } from '@livedoc/api-client';
import {
  CLIENT_HEADER,
  type WorkbookResponse,
  type WorkbookSheetAddRequest,
} from '@livedoc/api-schema';
import { AGENT_LOCALE, makeSheetId, WORKBOOK_SHEETS_MAX, WorkbookRecord } from '@livedoc/sheets';
import {
  fileOpenRefusalWords,
  fileParts,
  importReport,
  importReportLine,
  importSheets,
  picturesPlaced,
  readSpreadsheetFile,
  sheetsToJoin,
  threadBatches,
  type FileLoss,
  type SheetImportBackend,
  type SheetsFromFile,
} from '@livedoc/sheets/files';
import { apiRefusalOf } from '../plan/api-refusal';
import { galleryPictureStore } from './import-pictures-upload';
import { sheetWritesPath } from './sheet-state';

export type ReplaceSpreadsheetInput = {
  documentId: string;
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  // The workbook rev the file was written from; null replaces whatever the spreadsheet holds now.
  baseRev: number | null;
};

export type ReplacedSpreadsheet =
  | { ok: true; sheets: number; report: string[] }
  | { ok: false; stale: true }
  // `code`: the file's rejection (a `FileOpenRejection`), or the api's code for a request it refused.
  // `status`: 422 for a file that does not read, else the api's.
  | { ok: false; stale: false; status: number; code: string; message: string };

const documentPath = (documentId: string) => `/documents/${encodeURIComponent(documentId)}`;

/** Where the shared flow's changes land: the workbook's sheet doors, a file's sheet sent in parts. */
export function apiSheetDoors(
  api: ApiClient,
  documentId: string,
  headers: Record<string, string>,
  log: (event: string, data: Record<string, unknown>) => void,
): SheetImportBackend {
  const sheets = `${documentPath(documentId)}/workbook/sheets`;
  // Each answer's body is not needed (a delete answers none): the change made is the room's to tell.
  const post = (path: string, body: unknown) =>
    api.text(path, { method: 'POST', headers, body: JSON.stringify(body) }).then(() => undefined);
  const remove = (sheetId: string) =>
    api
      .text(`${sheets}/${encodeURIComponent(sheetId)}`, { method: 'DELETE', headers })
      .then(() => undefined);
  return {
    put: async ({ tabId, sheetId, name, after, restore, seed }) => {
      // A kept sheet comes back under its own name and ids (a change taken back); a file's sheet holds its seed.
      if (restore || !seed) {
        const add: WorkbookSheetAddRequest = { tabId, sheetId, after: after ?? '' };
        await post(sheets, add);
        return;
      }
      const parts = fileParts([{ ...seed, id: sheetId, title: name }]);
      const first = parts.seeds[0]!;
      const add: WorkbookSheetAddRequest = {
        tabId,
        sheetId,
        after: after ?? '',
        name,
        seed: { layout: first.layout, cells: first.cells },
      };
      await post(sheets, add);
      try {
        for (const part of parts.parts)
          await post(sheetWritesPath(documentId, part.sheetId), {
            write: part.write,
            wid: crypto.randomUUID(),
            unchecked: true,
          });
      } catch (error) {
        // A half-made sheet is taken back out; the refusal is the caller's.
        await remove(sheetId).catch((e: unknown) =>
          log('[workbook] half-made sheet not taken out', { error: String(e) }),
        );
        throw error;
      }
    },
    take: ({ sheetId }) => remove(sheetId),
    rename: ({ sheetId, name }) =>
      post(`${sheets}/${encodeURIComponent(sheetId)}/rename`, { name }),
  };
}

export async function replaceSpreadsheet(
  api: ApiClient,
  input: ReplaceSpreadsheetInput,
  client: 'mcp' | 'cli',
  // Where the flow's decisions are logged: the CLI's debug log.
  log: (line: string) => void,
): Promise<ReplacedSpreadsheet> {
  const headers = { [CLIENT_HEADER]: client };
  const say = (event: string, data: Record<string, unknown>) =>
    log(`${event} ${JSON.stringify(data)}`);
  const refused = (status: number, code: string, message: string): ReplacedSpreadsheet => ({
    ok: false,
    stale: false,
    status,
    code,
    message,
  });
  const read = await readSpreadsheetFile(
    { fileName: input.fileName, name: input.fileName, bytes: input.bytes },
    WorkbookRecord.create({ locale: AGENT_LOCALE, timeZone: 'UTC' }),
    { log: say },
  );
  if (typeof read === 'string') return refused(422, read, fileOpenRefusalWords(read));
  try {
    const now = await api.json<WorkbookResponse>(
      `${documentPath(input.documentId)}/workbook?rows=0-0`,
      { headers },
    );
    if (input.baseRev !== null && now.rev !== input.baseRev) {
      say('[workbook] replace stale', { base: input.baseRev, now: now.rev });
      return { ok: false, stale: true };
    }
    const losses: FileLoss[] = [...read.made.losses];
    let made: SheetsFromFile = read.made;
    if (made.pictures?.length) {
      const placed = await picturesPlaced(
        made.sheets,
        made.pictures,
        galleryPictureStore(api, headers, say),
        losses,
      );
      made = { ...made, sheets: placed.sheets };
    }
    // Every sheet goes: the file's take their places, all of them but the one the spreadsheet keeps till the last.
    const joining = sheetsToJoin(made, {
      titles: [],
      layouts: [],
      room: WORKBOOK_SHEETS_MAX - 1,
      comments: true,
    });
    losses.push(...joining.losses);
    // A spreadsheet holds a sheet on every tab, and always one.
    const tabs = now.sheets.map((s) => ({ id: s.tabId, name: s.title }));
    const sheetOnTab = new Map(now.sheets.map((s) => [s.tabId, { id: s.id }]));
    await importSheets(
      {
        tabs: () => tabs,
        openTabId: () => tabs[0]!.id,
        sheetOf: (tabId) => sheetOnTab.get(tabId),
        backend: () => apiSheetDoors(api, input.documentId, headers, say),
        newIds: () => ({ tabId: crypto.randomUUID(), sheetId: makeSheetId() }),
        log: say,
      },
      joining.sheets,
      true,
    );
    // The spreadsheet takes the file's standard (D592); a conversion refused leaves the sheets replaced, said.
    const notes: string[] = [];
    if (!WorkbookRecord.sameStandard(now.workbook.format, read.record.format))
      await api
        .text(`${documentPath(input.documentId)}/workbook/conversion`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ format: read.record.format }),
        })
        .catch((error: unknown) => {
          const refusal = apiRefusalOf(error);
          if (!refusal) throw error;
          say('[workbook] replace not converted', { code: refusal.code });
          notes.push(`The spreadsheet kept its ${now.workbook.format} format: ${refusal.message}`);
        });
    for (const sheet of joining.sheets)
      for (const batch of threadBatches(sheet.threads ?? []))
        await api
          .text(
            `${documentPath(input.documentId)}/sheets/${encodeURIComponent(sheet.id)}/file-threads`,
            {
              method: 'POST',
              headers,
              body: JSON.stringify({ threads: batch }),
            },
          )
          .catch((error: unknown) => {
            say('[workbook] replace threads refused', { error: String(error) });
            losses.push({ k: 'threads_left', sheet: sheet.title, count: batch.length });
          });
    say('[workbook] replaced', { sheets: joining.sheets.length, format: read.record.format });
    return {
      ok: true,
      sheets: joining.sheets.length,
      report: [...importReport(losses).map(importReportLine), ...notes],
    };
  } catch (error) {
    const refusal = apiRefusalOf(error);
    if (!refusal || (error as ApiError).status === 401) throw error;
    return refused(
      (error as ApiError).status,
      refusal.code,
      `Nothing was replaced: ${refusal.message}`,
    );
  }
}
