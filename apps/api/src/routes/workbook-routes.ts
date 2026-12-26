// A spreadsheet's workbook doors (docs/specs/029-sheets/files-and-print.md, standard-mapping.md); its settings and its
// sheets' changes have their own (workbook-settings-route.ts, workbook-sheet-routes.ts):
//   GET /api/documents/<id>/workbook/file?format=ods|fods|xlsx  the workbook as a file, written from the room's sheets
// with every value the engine works out cached beside its formula; in the other standard, a converted copy (the
// workbook keeps its format, files-and-print.md "Download"). A read, gated as the sheets are; a tab-scoped link
// is never offered on a sheet tab (spreadsheet.md "The workbook shape"), so one reaches no file. Answered inside the
// document's room.
//   GET /api/documents/<id>/workbook/file?format=csv|tsv&tab=<tabId>  the open sheet as CSV or TSV, values as shown.
//   GET /api/documents/<id>/workbook/link?sheet=<sheetId>  a sheet read by another document (workbook-link-route.ts).
import { refuseCopyOut } from './copy-out-gate';
import { WorkbookRecord, type WorkbookFormat } from '@livedoc/sheets';
import { SERVER_READS_MAX, workbookEngine } from '@livedoc/sheets';
import { writeSheetText, writeWorkbook } from '@livedoc/sheets/files';
import { getDocumentMeta } from '../db';
import { readWorkbook, readWorkbookRev } from '../db/workbook';
import { keptPicture, type Drawn } from '../drawings/kept-pictures';
import { tabEtag } from '@livedoc/api-schema';
import { readKept } from '../db/workbook-kept';
import { downloadFileName } from '@livedoc/office-packages';
import { CORS_HEADERS, forbidden, methodNotAllowed } from '../responses';
import type { DocumentRouteContext } from './context';
import { openWorkbook } from './sheet-page-routes';
import { sheetCaller, workbookRefused } from './sheet-route-kit';
import { saveSettings } from './workbook-settings-route';
import { saveFunctions } from './workbook-functions-route';
import { conversionLosses, convert } from './workbook-conversion-route';
import { keepFileContent, readKeptContent } from './workbook-kept-route';
import { allowImports, fetchImport } from './sheet-imports-route';
import { handleWorkbookSheetRoutes } from './workbook-sheet-routes';
import { readWorkbookLink } from './workbook-link-route';
import { connectForm, unlinkForm } from './workbook-form-link-route';
import { loadSpreadsheetSheets } from './workbook-sheets-load';
import { readWorkbookPictures } from './workbook-pictures';
import { fillSpreadsheetCards } from './spreadsheet-cards';
import { gateParticipate } from './context';
import { readWorkbookThreads } from '../db/sheet-threads';
import { fileThreadsBySheet } from '../document-room/sheet-thread-files';

const FILE_MEDIA_TYPES: Record<WorkbookFormat, string> = {
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  fods: 'application/vnd.oasis.opendocument.spreadsheet-flat-xml',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** A file name safe in a Content-Disposition header, from the document's name. */
export function workbookFileName(name: string, format: WorkbookFormat): string {
  return downloadFileName(name, format, UNTITLED_SPREADSHEET);
}

// What a spreadsheet with no name is called (spreadsheet.md "Making a spreadsheet").
const UNTITLED_SPREADSHEET = 'Untitled spreadsheet';

async function file(ctx: DocumentRouteContext, documentId: string): Promise<Response> {
  const started = Date.now();
  const caller = await sheetCaller(ctx, documentId, 'read');
  if (caller instanceof Response) return caller;
  if (caller.scopeTab) return forbidden();
  // Every file of the workbook, a sheet's CSV and TSV too, is copying out (copy-out.md).
  const refused = await refuseCopyOut(
    ctx,
    { id: documentId, ownerId: caller.ownerId, teamId: caller.teamId },
    'workbook-file',
  );
  if (refused) return refused;
  // The rev is read before what the file holds, so a file's rev is never newer than its content (sheet-store.md
  // "The workbook rev").
  const rev = await readWorkbookRev(ctx.env, documentId);
  const record = await readWorkbook(ctx.env, documentId);
  if (!record) return workbookRefused('workbook_not_found', 404);
  const asked = ctx.url.searchParams.get('format') ?? record.format;
  if (asked === 'csv' || asked === 'tsv') return sheetFile(ctx, documentId, record, asked);
  if (!WorkbookRecord.isFormat(asked)) return workbookRefused('file_type_unknown', 400);
  const name = (await getDocumentMeta(ctx.env, documentId))?.name ?? '';
  // Its comment threads, for whoever may comment: a Viewer's file holds none (standard-mapping.md "Comments in the
  // file", D655).
  const comments = await gateParticipate(ctx, documentId, caller.ownerId, caller.teamId);
  // Written once for each state of the workbook (document-snapshots.md "Drawn once"), by its rev and what else a file
  // holds: the name in its metadata, and whether the reader's has the comments.
  const made = await keptPicture(
    {
      documentId,
      tabId: 'workbook',
      of: `file/${asked}/${comments ? 'comments' : 'plain'}/${name}`,
      version: String(rev),
    },
    () => writeFile(ctx, documentId, { record, name, asked, comments, rev, started }),
    ctx.waitUntil,
  );
  if (made?.type !== 'file') return workbookRefused('workbook_not_found', 404);
  const { body } = made;
  return new Response(body, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'no-cache',
      'Content-Type': FILE_MEDIA_TYPES[asked],
      'Content-Disposition': `attachment; filename="${workbookFileName(name, asked)}"`,
      ...(rev === null ? {} : { ETag: tabEtag(rev) }),
    },
  });
}

type FileAsked = {
  record: WorkbookRecord;
  name: string;
  asked: WorkbookFormat;
  comments: boolean;
  rev: number | null;
  started: number;
};

// The file itself. One whose functions read cards holds what its reader may see of them, so it is that reader's alone.
async function writeFile(
  ctx: DocumentRouteContext,
  documentId: string,
  { record, name, asked, comments, rev, started }: FileAsked,
): Promise<Drawn> {
  const [sheets, kept] = await Promise.all([
    loadSpreadsheetSheets(ctx.env, documentId),
    readKept(ctx.env, documentId),
  ]);
  // The file's kept content goes into files of its standard only (standard-mapping.md "Unknown content", D109).
  // Its pictures' bytes from the gallery, for the images the document may serve (D626).
  const pictures = await readWorkbookPictures(ctx.env, documentId, sheets);
  const threads = comments
    ? fileThreadsBySheet(await readWorkbookThreads(ctx.env, documentId, null))
    : undefined;
  // The card functions' values from the cards' document, read with the downloader's own access (plan-links.md).
  const engine = workbookEngine(sheets, record, SERVER_READS_MAX);
  await fillSpreadsheetCards(engine, ctx, record);
  const written = writeWorkbook(sheets, record, name, asked, kept, pictures, threads, engine);
  console.info(
    `[workbook] file written document=${documentId} rev=${rev ?? 'none'} format=${asked} sheets=${sheets.length} bytes=${written.data.byteLength} losses=${written.losses.length} threads=${threads ? [...threads.values()].flat().length : 'none'} overworked=${engine.overworked} ms=${Date.now() - started}`,
  );
  return {
    picture: { type: 'file', body: written.data },
    keep: rev !== null && !engine.usesCards(),
  };
}

const TEXT_MEDIA_TYPES = {
  csv: 'text/csv; charset=utf-8',
  tsv: 'text/tab-separated-values; charset=utf-8',
} as const;

// The open sheet (by its tab) as CSV or TSV (files-and-print.md "Download", D118): values as shown, injection-safe,
// named `<spreadsheet> - <sheet>` as Google names it.
async function sheetFile(
  ctx: DocumentRouteContext,
  documentId: string,
  record: WorkbookRecord,
  asked: 'csv' | 'tsv',
): Promise<Response> {
  const started = Date.now();
  const [meta, sheets] = await Promise.all([
    getDocumentMeta(ctx.env, documentId),
    loadSpreadsheetSheets(ctx.env, documentId),
  ]);
  const engine = workbookEngine(sheets, record, SERVER_READS_MAX);
  await fillSpreadsheetCards(engine, ctx, record);
  const written = writeSheetText(
    sheets,
    record,
    ctx.url.searchParams.get('tab') ?? '',
    asked === 'csv' ? ',' : '\t',
    engine,
  );
  if (!written) return workbookRefused('sheet_not_found', 404);
  // CSV holds values alone, so one that was not worked out would be missing without a word.
  if (engine.overworked) return workbookRefused('workbook_too_heavy', 413);
  const name = `${meta?.name ?? UNTITLED_SPREADSHEET} - ${written.title}`;
  const body = new TextEncoder().encode(written.text);
  console.info(
    `[workbook] sheet file written document=${documentId} format=${asked} bytes=${body.byteLength} ms=${Date.now() - started}`,
  );
  return new Response(body, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'no-cache',
      'Content-Type': TEXT_MEDIA_TYPES[asked],
      'Content-Disposition': `attachment; filename="${downloadFileName(name, asked, UNTITLED_SPREADSHEET)}"`,
    },
  });
}

/** The workbook routes, or null for a path that is not theirs. */
export async function handleWorkbookRoutes(ctx: DocumentRouteContext): Promise<Response | null> {
  const { segments, request } = ctx;
  if (segments[3] !== 'workbook') return null;
  const documentId = segments[2]!;
  if (segments.length === 4)
    return request.method === 'GET' ? openWorkbook(ctx, documentId) : methodNotAllowed();
  if (segments.length === 5 && segments[4] === 'file')
    return request.method === 'GET' ? file(ctx, documentId) : methodNotAllowed();
  if (segments.length === 5 && segments[4] === 'settings')
    return request.method === 'PUT' ? saveSettings(ctx, documentId) : methodNotAllowed();
  if (segments.length === 5 && segments[4] === 'functions')
    return request.method === 'PUT' ? saveFunctions(ctx, documentId) : methodNotAllowed();
  // One word for both doors: each new word this deep multiplies the route-parity probe's sweep.
  if (segments.length === 5 && segments[4] === 'conversion') {
    if (request.method === 'GET') return conversionLosses(ctx, documentId);
    return request.method === 'POST' ? convert(ctx, documentId) : methodNotAllowed();
  }
  if (segments.length === 5 && segments[4] === 'kept') {
    if (request.method === 'GET') return readKeptContent(ctx, documentId);
    return request.method === 'POST' ? keepFileContent(ctx, documentId) : methodNotAllowed();
  }
  // One word for reading a sheet from another document and for the forms that write into one (plan-links.md).
  if (segments.length === 5 && segments[4] === 'link') {
    if (request.method === 'GET') return readWorkbookLink(ctx, documentId);
    if (request.method === 'POST')
      return connectForm(ctx, documentId, await ctx.request.json().catch(() => null));
    return request.method === 'DELETE' ? unlinkForm(ctx, documentId) : methodNotAllowed();
  }
  if (segments.length === 5 && segments[4] === 'imports') {
    if (request.method === 'GET') return fetchImport(ctx, documentId);
    return request.method === 'POST' ? allowImports(ctx, documentId) : methodNotAllowed();
  }
  return handleWorkbookSheetRoutes(ctx);
}
