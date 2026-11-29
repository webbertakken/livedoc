// A spreadsheet's versions and a cell's edit history (docs/specs/029-sheets/sheet-store.md "The history's api"):
//   GET  /api/documents/<id>/workbook/versions                 the versions, newest first, and the trimmed mark
//   POST /api/documents/<id>/workbook/versions                 names the current version ({ name })
//   GET  /api/documents/<id>/workbook/versions/<versionId>     the version, as a delta over the workbook now
//   PUT  /api/documents/<id>/workbook/versions/<versionId>     names, renames or unnames it ({ name })
//   POST /api/documents/<id>/workbook/versions/<versionId>     restores it (workbook-version-restore.ts)
//   GET  /api/documents/<id>/sheets/<sheetId>/history?r=<rowId>&c=<colId>   a cell's edit history
// Editors only, never on a tab-scoped link (review.md "Who may do what"); a document that is no spreadsheet is
// workbook_not_found.
import {
  parseVersionName,
  type SheetVersionError,
  type SheetVersionListDto,
  type SheetVersionReadDto,
  type SheetVersionSheetDto,
  type SheetVersionWriteDto,
} from '@livedoc/api-schema';
import { SHEET_VERSION_CHANGES_MAX, SHEET_VERSION_NAME_MAX_CHARS } from '@livedoc/sheets';
import { listSheets } from '../db';
import { isSpreadsheet } from '../db/workbook';
import { forbidden, json, methodNotAllowed } from '../responses';
import { relaySheetVersions } from '../room-client';
import { readCellHistory } from '../sheet-history/cell-history';
import {
  readChanges,
  readStateAt,
  type VersionDelta,
  type VersionShapeSheet,
} from '../sheet-history/read';
import { readAxes } from '../db/sheet-axes';
import {
  listVersions,
  nameCurrentVersion,
  nameVersion,
  readVersionRecord,
} from '../sheet-history/versions';
import { versionDto } from './workbook-version-dto';
import { restoreVersion } from './workbook-version-restore';
import { readBody, type DocumentRouteContext } from './context';
import { writer } from './item-route-kit';
import { sheetCaller, workbookRefused } from './sheet-route-kit';

const refused = (error: SheetVersionError, status: number) => {
  console.info('[sheet-history] refused', { error });
  return json({ error }, { status });
};

// An Editor of a spreadsheet, on no tab-scoped link: the caller, or the refusal.
async function historyEditor(ctx: DocumentRouteContext, documentId: string) {
  const caller = await sheetCaller(ctx, documentId, 'edit');
  if (caller instanceof Response) return caller;
  if (caller.scopeTab) return forbidden();
  if (!(await isSpreadsheet(ctx.env, documentId)))
    return workbookRefused('workbook_not_found', 404);
  return caller;
}

async function list(ctx: DocumentRouteContext, documentId: string): Promise<Response> {
  const { versions, trimmed } = await listVersions(ctx.env, documentId);
  const body: SheetVersionListDto = { versions: versions.map(versionDto), trimmed };
  return json(body);
}

async function read(ctx: DocumentRouteContext, documentId: string, versionId: string) {
  const version = await readVersionRecord(ctx.env, documentId, versionId);
  if (!version) return refused('version_not_found', 404);
  const mark = await ctx.env.DOCUMENT_DB.prepare(
    `SELECT shape, (SELECT coalesce(max(p.seq), 0) FROM sheet_versions p
                     WHERE p.document_id = v.document_id AND p.seq < v.seq) AS previous
       FROM sheet_versions v WHERE v.document_id = ? AND v.id = ?`,
  )
    .bind(documentId, versionId)
    .first<{ shape: string; previous: number }>();
  const shape = JSON.parse(mark!.shape) as VersionShapeSheet[];
  const [delta, changes, now] = await Promise.all([
    readStateAt(ctx.env, documentId, version.seq, shape),
    readChanges(ctx.env, documentId, mark!.previous, version.seq, SHEET_VERSION_CHANGES_MAX),
    ctx.env.DOCUMENT_DB.prepare(
      `SELECT s.id, s.rev, EXISTS (SELECT 1 FROM document_tabs dt
                                    WHERE dt.document_id = s.document_id AND dt.tab_id = s.tab_id) AS live
         FROM sheets s WHERE s.document_id = ?`,
    )
      .bind(documentId)
      .all<{ id: string; rev: number; live: number }>(),
  ]);
  const stored = new Map(now.results.map((s) => [s.id, s]));
  const deletedSince = shape.filter((s) => stored.has(s.id) && !stored.get(s.id)!.live);
  const whole = new Map(
    (deletedSince.length
      ? await listSheets(ctx.env, documentId, { ids: deletedSince.map((s) => s.id) })
      : []
    ).map((s) => [s.id, s]),
  );
  const orders = await ordersAsWere(ctx, documentId, delta);
  const sheets: Record<string, SheetVersionSheetDto> = {};
  for (const s of shape) {
    const d = delta.sheets[s.id];
    const head = stored.get(s.id);
    sheets[s.id] = {
      rev: head?.rev ?? 0,
      ...(head ? {} : { gone: true as const }),
      ...(whole.has(s.id) ? { stored: whole.get(s.id)! } : {}),
      ...(d?.title !== undefined ? { title: d.title } : {}),
      ...(d?.layout !== undefined ? { layout: d.layout } : {}),
      ...(orders.get(s.id) ?? {}),
      cells: head ? (d?.cells ?? []) : [],
    };
  }
  const body: SheetVersionReadDto = {
    version: versionDto(version),
    shape,
    sheets,
    ...(delta.workbook ? { workbook: delta.workbook } : {}),
    changes: changes.filter((c) => sheets[c.sheetId]),
  };
  console.info('[sheet-history] version read', {
    documentId,
    cells: Object.values(sheets).reduce((n, s) => n + s.cells.length, 0),
    changes: body.changes.length,
  });
  return json(body);
}

// Each order a version changed, whole as it was: the chunks stored now with each recorded one laid over them.
async function ordersAsWere(
  ctx: DocumentRouteContext,
  documentId: string,
  delta: VersionDelta,
): Promise<Map<string, { rows?: string[]; cols?: string[] }>> {
  const changed = Object.entries(delta.sheets).filter(([, d]) => d.axes);
  const out = new Map<string, { rows?: string[]; cols?: string[] }>();
  if (changed.length === 0) return out;
  const now = await readAxes(
    ctx.env,
    documentId,
    changed.map(([id]) => id),
  );
  for (const [id, d] of changed) {
    const order: { rows?: string[]; cols?: string[] } = {};
    for (const axis of ['r', 'c'] as const) {
      const was = d.axes![axis];
      if (Object.keys(was).length === 0) continue;
      const chunks = new Map((now.get(id)?.[axis] ?? []).map((ch) => [ch.key, ch.ids]));
      for (const [key, ids] of Object.entries(was)) {
        if (ids === null) chunks.delete(Number(key));
        else chunks.set(Number(key), JSON.parse(ids) as string[]);
      }
      const whole = [...chunks.entries()].sort(([a], [b]) => a - b).flatMap(([, ids]) => ids);
      order[axis === 'r' ? 'rows' : 'cols'] = whole;
    }
    out.set(id, order);
  }
  return out;
}

async function nameCurrent(ctx: DocumentRouteContext, documentId: string, owner: string) {
  const name = parseVersionName(await readBody(ctx), SHEET_VERSION_NAME_MAX_CHARS);
  if (!name.ok) return refused(name.error, 400);
  if (!name.name) return refused('version_name_invalid', 400);
  const by = await writer(ctx, owner);
  const named = await nameCurrentVersion(ctx.env, documentId, name.name, by, Date.now());
  if ('refused' in named)
    return refused(named.refused, named.refused === 'named_versions_full' ? 409 : 400);
  return answerVersion(ctx, documentId, named.id, 'named-current');
}

async function name(ctx: DocumentRouteContext, documentId: string, versionId: string) {
  const name = parseVersionName(await readBody(ctx), SHEET_VERSION_NAME_MAX_CHARS);
  if (!name.ok) return refused(name.error, 400);
  const problem = await nameVersion(ctx.env, documentId, versionId, name.name ?? '');
  if (problem)
    return refused(
      problem,
      problem === 'version_not_found' ? 404 : problem === 'named_versions_full' ? 409 : 400,
    );
  return answerVersion(ctx, documentId, versionId, name.name ? 'named' : 'unnamed');
}

async function answerVersion(
  ctx: DocumentRouteContext,
  documentId: string,
  versionId: string,
  change: string,
) {
  const version = await readVersionRecord(ctx.env, documentId, versionId);
  if (!version) return refused('version_not_found', 404);
  console.info(`[sheet-history] ${change} document=${documentId}`);
  ctx.waitUntil?.(relaySheetVersions(ctx.env, documentId));
  const body: SheetVersionWriteDto = { version: versionDto(version) };
  return json(body);
}

/** The versions' routes, or null for a path that is not theirs. */
export async function handleWorkbookVersionRoutes(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { segments, request } = ctx;
  if (segments[3] !== 'workbook' || segments[4] !== 'versions') return null;
  if (segments.length !== 5 && segments.length !== 6) return null;
  const documentId = segments[2]!;
  const versionId = segments[5];
  const method = request.method;
  if (
    versionId === undefined
      ? method !== 'GET' && method !== 'POST'
      : method !== 'GET' && method !== 'PUT' && method !== 'POST'
  )
    return methodNotAllowed();
  const caller = await historyEditor(ctx, documentId);
  if (caller instanceof Response) return caller;
  if (versionId === undefined)
    return method === 'GET' ? list(ctx, documentId) : nameCurrent(ctx, documentId, caller.owner);
  if (method === 'POST') return restoreVersion(ctx, caller, versionId);
  return method === 'GET' ? read(ctx, documentId, versionId) : name(ctx, documentId, versionId);
}

/** A cell's edit history: `/sheets/<sheetId>/history?r=<rowId>&c=<colId>`, or null for another path. A query, not
 *  path words, keeps the route-parity probe's sweep small. */
export async function handleSheetCellHistory(ctx: DocumentRouteContext): Promise<Response | null> {
  const { segments, request } = ctx;
  if (segments.length !== 6 || segments[3] !== 'sheets' || segments[5] !== 'history') return null;
  if (request.method !== 'GET') return methodNotAllowed();
  const documentId = segments[2]!;
  const caller = await historyEditor(ctx, documentId);
  if (caller instanceof Response) return caller;
  const rowId = ctx.url.searchParams.get('r');
  const colId = ctx.url.searchParams.get('c');
  if (!rowId || !colId) return workbookRefused('write_invalid', 400);
  return json(await readCellHistory(ctx.env, documentId, segments[4]!, rowId, colId));
}
