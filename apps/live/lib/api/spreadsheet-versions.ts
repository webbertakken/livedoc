// A spreadsheet's history (docs/specs/029-sheets/sheet-store.md "The history's api"): its versions, one read as what
// differs now, naming the current one or any, restoring one, a cell's edit history, and the sheets a version is laid
// over. Editors only, never on a tab-scoped link; the api refuses others.
import type { ApiAction } from '@livedoc/api-schema';
import type {
  SheetActivityDto,
  SheetCellHistoryDto,
  SheetsResponse,
  SheetVersionListDto,
  SheetVersionReadDto,
  SheetVersionRestoreDto,
  SheetVersionWriteDto,
} from '@livedoc/api-schema';
import type { SheetJson, WorkbookRecord } from '@livedoc/sheets';
import { API_BASE, apiFetch, apiHeaders, expectOk } from './core';
import type { WorkbookScope } from './workbook';

// Sheets named in one read (sheet-store.md D7).
const SHEETS_A_READ = 50;

const documentUrl = (scope: WorkbookScope) =>
  `${API_BASE}/documents/${encodeURIComponent(scope.documentId)}`;

const versionsUrl = (scope: WorkbookScope, versionId?: string) =>
  `${documentUrl(scope)}/workbook/versions${versionId === undefined ? '' : `/${encodeURIComponent(versionId)}`}`;

async function call<T>(
  scope: WorkbookScope,
  url: string,
  what: ApiAction,
  method: 'GET' | 'POST' | 'PUT' = 'GET',
  body?: unknown,
): Promise<T> {
  const headers = await apiHeaders(scope.ownerId, { share: scope.shareCode });
  const res = await apiFetch(url, {
    method,
    headers: body === undefined ? headers : { ...headers, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return expectOk<T>(res, what);
}

/** The versions, newest first, and when and why the history was last trimmed. */
export function apiListSpreadsheetVersions(scope: WorkbookScope): Promise<SheetVersionListDto> {
  return call(scope, versionsUrl(scope), 'spreadsheet versions');
}

/** One version as what differs from the workbook now, with the cells it changed. */
export function apiReadSpreadsheetVersion(
  scope: WorkbookScope,
  versionId: string,
): Promise<SheetVersionReadDto> {
  return call(scope, versionsUrl(scope, versionId), 'spreadsheet version');
}

/** Names the current version: the newest when nothing changed since it, else a version of now. */
export function apiNameCurrentSpreadsheetVersion(
  scope: WorkbookScope,
  name: string,
): Promise<SheetVersionWriteDto> {
  return call(scope, versionsUrl(scope), 'spreadsheet version name', 'POST', { name });
}

/** Names, renames or (an empty name) unnames a version. */
export function apiNameSpreadsheetVersion(
  scope: WorkbookScope,
  versionId: string,
  name: string,
): Promise<SheetVersionWriteDto> {
  return call(scope, versionsUrl(scope, versionId), 'spreadsheet version name', 'PUT', { name });
}

/** Restores a version: answers the version of the result and the one taken just before it (what Undo restores). */
export function apiRestoreSpreadsheetVersion(
  scope: WorkbookScope,
  versionId: string,
): Promise<SheetVersionRestoreDto> {
  return call(scope, versionsUrl(scope, versionId), 'spreadsheet version restore', 'POST', {});
}

/** A cell's edit history, newest first. */
export function apiReadCellHistory(
  scope: WorkbookScope,
  cell: { sheetId: string; r: string; c: string },
): Promise<SheetCellHistoryDto> {
  const q = new URLSearchParams({ r: cell.r, c: cell.c }).toString();
  return call(
    scope,
    `${documentUrl(scope)}/sheets/${encodeURIComponent(cell.sheetId)}/history?${q}`,
    'cell edit history',
  );
}

/** The named sheets (or `all` the workbook's, in tab order) whole, as stored now, and the workbook's record (null
 *  when none were named): what a version is laid over. */
export async function apiReadVersionBase(
  scope: WorkbookScope,
  ids: readonly string[] | 'all',
): Promise<{ sheets: SheetJson[]; workbook: WorkbookRecord | null }> {
  if (ids === 'all') {
    const read = await call<SheetsResponse>(scope, `${documentUrl(scope)}/sheets`, 'sheets');
    return { sheets: read.sheets, workbook: read.workbook ?? null };
  }
  const sheets: SheetJson[] = [];
  let workbook: WorkbookRecord | null = null;
  for (let i = 0; i < ids.length; i += SHEETS_A_READ) {
    const q = new URLSearchParams({ ids: ids.slice(i, i + SHEETS_A_READ).join(',') }).toString();
    const read = await call<SheetsResponse>(scope, `${documentUrl(scope)}/sheets?${q}`, 'sheets');
    sheets.push(...read.sheets);
    workbook ??= read.workbook ?? null;
  }
  return { sheets, workbook };
}

/** Who edited the spreadsheet, the most recent first, and when its kept history starts. */
export function apiReadSpreadsheetActivity(scope: WorkbookScope): Promise<SheetActivityDto> {
  return call(scope, `${documentUrl(scope)}/workbook/activity`, 'spreadsheet activity');
}
