// A spreadsheet changed in its file and in LiveDoc, merged (docs/specs/027-repositories/native-files.md 'A
// spreadsheet', both moved): the file and its base read as File › Open reads them, LiveDoc's sheets as they stand,
// the merge planned (./merge/spreadsheet-merge-plan.ts), then each sheet's writes sent as one strict sheet changeset
// at the revision read. A sheet that moved meanwhile is merged again from a fresh read, up to SYNC_MERGE_ATTEMPTS
// times; what was written before is then LiveDoc's, so it is never written twice.
import { ApiError, type ApiClient } from '@livedoc/api-client';
import { CLIENT_HEADER, type SheetChangesetRequest } from '@livedoc/api-schema';
import { AGENT_LOCALE, WorkbookRecord } from '@livedoc/sheets';
import {
  fileOpenRefusalWords,
  readSpreadsheetFile,
  type FileOpenRejection,
} from '@livedoc/sheets/files';
import { apiRefusalOf } from '../plan/api-refusal';
import type { SheetItem } from './merge/sheet-items';
import { readSides, type MergeSheet } from './merge/sheet-sides';
import { planSpreadsheetMerge } from './merge/spreadsheet-merge-plan';
import { readSheetsState, sheetChangesetsPath } from './sheet-state';

/** How many times a merge reads again when a sheet moved under it (repository-link.md constants). Safe range: 1-10. */
export const SYNC_MERGE_ATTEMPTS = 3;

export type MergeSpreadsheetInput = {
  documentId: string;
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  // The file as it was last written (null: none found, a baseless merge).
  base: Uint8Array<ArrayBuffer> | null;
  // The file's path, as its notes name it, and the changesets' summary.
  path: string;
  summary: string;
};

export type MergedSpreadsheet =
  | { ok: true; conflicts: string[]; unapplied: SheetItem[]; baseless: boolean }
  // `code`: the file's rejection (a `FileOpenRejection`), the api's code, or `stale_sheet` past the attempts.
  // `status`: 422 for a file that does not read, 412 past the attempts, else the api's.
  | { ok: false; status: number; code: string; message: string };

const STALE_WORDS = `LiveDoc kept changing while the merge ran (${SYNC_MERGE_ATTEMPTS} attempts): sync again in a moment.`;

/** A file's sheets as the merge reads them, or why it does not read. */
async function sheetsOf(
  fileName: string,
  bytes: Uint8Array<ArrayBuffer>,
  say: (event: string, data: Record<string, unknown>) => void,
): Promise<MergeSheet[] | FileOpenRejection> {
  const read = await readSpreadsheetFile(
    { fileName, name: fileName, bytes },
    WorkbookRecord.create({ locale: AGENT_LOCALE, timeZone: 'UTC' }),
    { log: say },
  );
  return typeof read === 'string' ? read : read.made.sheets;
}

/**
 * A file's rows as text, sheet by sheet, each its cells' inputs as typed with a tab between, as a merge reads them:
 * how alike two files are (native-files.md 'Renames and moves'). None when it does not read.
 */
export async function spreadsheetRowsOf(
  fileName: string,
  bytes: Uint8Array<ArrayBuffer>,
  log: (line: string) => void,
): Promise<string[] | null> {
  const sheets = await sheetsOf(fileName, bytes, (event, data) =>
    log(`${event} ${JSON.stringify(data)}`),
  );
  if (typeof sheets === 'string') return null;
  return readSides(sheets).flatMap((side) =>
    side.readings.map((reading) => (JSON.parse(reading) as string[]).join('\t')),
  );
}

const isStale = (error: unknown) => error instanceof ApiError && error.status === 412;

export async function mergeSpreadsheet(
  api: ApiClient,
  input: MergeSpreadsheetInput,
  client: 'mcp' | 'cli',
  log: (line: string) => void,
): Promise<MergedSpreadsheet> {
  const headers = { [CLIENT_HEADER]: client, 'Content-Type': 'application/json' };
  const say = (event: string, data: Record<string, unknown>) =>
    log(`${event} ${JSON.stringify(data)}`);
  const file = await sheetsOf(input.fileName, input.bytes, say);
  if (typeof file === 'string')
    return { ok: false, status: 422, code: file, message: fileOpenRefusalWords(file) };
  // A base that no longer reads is no base: the merge is baseless, and says so.
  const base = input.base && (await sheetsOf(input.fileName, input.base, say));
  if (typeof base === 'string') say('[workbook] merge base unread', { rejection: base });
  try {
    for (let attempt = 1; attempt <= SYNC_MERGE_ATTEMPTS; attempt++) {
      const { sheets } = await readSheetsState(api, input.documentId);
      const plan = planSpreadsheetMerge({
        base: typeof base === 'string' ? null : base,
        file,
        live: sheets,
        path: input.path,
        newRowId: () => crypto.randomUUID(),
      });
      try {
        for (const sheet of plan.sheets) {
          const body: SheetChangesetRequest = {
            writes: sheet.writes,
            summary: input.summary,
            rev: sheet.rev,
            strict: true,
          };
          await api.text(sheetChangesetsPath(input.documentId, sheet.sheetId), {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
          });
        }
      } catch (error) {
        if (!isStale(error)) throw error;
        say('[workbook] merge stale', { attempt });
        continue;
      }
      say('[workbook] merged', {
        sheets: plan.sheets.length,
        conflicts: plan.conflicts.length,
        unapplied: plan.unapplied.length,
        baseless: plan.baseless,
      });
      const { conflicts, unapplied, baseless } = plan;
      return { ok: true, conflicts, unapplied, baseless };
    }
    return { ok: false, status: 412, code: 'stale_sheet', message: STALE_WORDS };
  } catch (error) {
    const refusal = apiRefusalOf(error);
    if (!refusal || (error as ApiError).status === 401) throw error;
    return {
      ok: false,
      status: (error as ApiError).status,
      code: refusal.code,
      message: `Nothing more was merged: ${refusal.message}`,
    };
  }
}
