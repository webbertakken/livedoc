// The worker's half of a split (docs/specs/029-sheets/migration.md "Split", "Share links"): from the room's seed, the
// spreadsheet "<Document> Sheets" is made through the create every document takes, as the document's owner, under the
// id keyed by the document (D528); its own room reads back each sheet's cells (`check=copy`); the document's room then
// lands its half. A failure after the spreadsheet is made sends it to the Trash. Once landed, each link to the whole
// document gains a twin on the spreadsheet, keeping its end, and the spreadsheet takes the document's share password.
import { trashDocument } from '../db';
import { generateShareCode } from '../db/share';
import { accountExists } from '../db/identity';
import { documentRoom } from '../document-room/document-client';
import {
  isRefusal,
  makeKeyedSpreadsheet,
  type SpreadsheetHost,
} from '../linked-spreadsheets/spreadsheet-maker';
import type { RouteContext } from '../routes/context';
import type { Env } from '../types';
import type { SheetRoomRun, SheetSplitSeed } from './sheet-migration-run';

/** The key's tab a split's spreadsheet is made under: one per document and owner (D528). */
export const SPLIT_KEY_TAB = 'sheets-migration';

/** A document the sweep splits: its id and name, and where and whose it is. */
export type SplitDocument = SpreadsheetHost & { readonly name: string };

/** What a split answers the sweep: the room's landing, or a failure named before the room was asked. */
export type SplitRun =
  | Exclude<SheetRoomRun, { outcome: 'split' }>
  | { outcome: 'failed'; reason: string; room?: undefined };

// The owner's own request context: the create runs as they would make it, from no request of theirs.
export async function ownerRouteContext(env: Env, ownerId: string): Promise<RouteContext> {
  const url = new URL('https://api.internal/api/documents');
  const account = (await accountExists(env, ownerId)) ? ownerId : null;
  return {
    request: new Request(url),
    env,
    url,
    segments: ['api', 'documents'],
    sessionAccountId: null,
    verifiedAccountId: account,
    accountEmail: null,
    resolveOwner: () => ownerId,
    token: null,
    workbench: null,
  };
}

/** Twins of the document's live links to the whole of it on the spreadsheet, and its share password; how many. */
export async function twinShareLinks(
  env: Env,
  documentId: string,
  spreadsheetId: string,
  now: number,
) {
  const links = await env.DB.prepare(
    `SELECT role, level, expiry, expires_at FROM share_links
      WHERE document_id = ? AND tab_id IS NULL AND purpose = 'share'
        AND (expires_at IS NULL OR expires_at > ?)
      ORDER BY created_at`,
  )
    .bind(documentId, now)
    .all<{
      role: string;
      level: string | null;
      expiry: string | null;
      expires_at: number | null;
    }>();
  const twins = (links.results ?? []).map((link) =>
    env.DB.prepare(
      `INSERT INTO share_links (code, document_id, role, level, created_at, expiry, expires_at, tab_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    ).bind(
      generateShareCode(),
      spreadsheetId,
      link.role,
      link.level,
      now,
      link.expiry,
      link.expires_at,
    ),
  );
  await env.DB.batch([
    ...twins,
    env.DB.prepare(
      `UPDATE documents SET share_password = (SELECT share_password FROM documents WHERE id = ?1),
         shareable = CASE WHEN ?3 > 0 THEN 1 ELSE shareable END
       WHERE id = ?2`,
    ).bind(documentId, spreadsheetId, twins.length),
  ]);
  return twins.length;
}

/** Split `doc` from its room's seed: the spreadsheet made and read back, then the document's half landed. */
export async function runSheetSplit(
  env: Env,
  doc: SplitDocument,
  seed: SheetSplitSeed,
  now: number,
): Promise<SplitRun> {
  const ctx = await ownerRouteContext(env, doc.ownerId);
  const made = await makeKeyedSpreadsheet(ctx, {
    host: doc,
    actor: doc.ownerId,
    key: { tabId: SPLIT_KEY_TAB },
    name: seed.name,
    tag: '[sheets-migrate]',
    content: () => ({ tabs: seed.tabs, sheets: seed.sheets, workbook: seed.workbook }),
  });
  if (isRefusal(made)) return { outcome: 'failed', reason: `spreadsheet_refused ${made.status}` };
  const spreadsheetId = made.documentId;
  const discard = async (why: string) => {
    await trashDocument(env, spreadsheetId, Date.now());
    console.warn(
      `[sheets-migrate] spreadsheet.discarded ${doc.id} spreadsheet=${spreadsheetId} ${why}`,
    );
  };
  const ids = Object.keys(seed.digests);
  const held = await documentRoom(env, spreadsheetId).sheetCellsDigests(ids);
  if (ids.some((id) => held[id] !== seed.digests[id])) {
    await discard('check=copy');
    return { outcome: 'failed', reason: 'check=copy' };
  }
  let landed: SheetRoomRun;
  try {
    landed = await documentRoom(env, doc.id).sheetMigrationRun(doc.name, {
      documentId: spreadsheetId,
      name: made.name,
      digests: seed.digests,
      edits: seed.edits,
    });
  } catch (error) {
    await discard(error instanceof Error ? error.name : typeof error);
    throw error;
  }
  if (landed.outcome !== 'migrated' || landed.kind !== 'split') {
    await discard(landed.outcome === 'failed' ? landed.reason : landed.outcome);
    return landed.outcome === 'failed'
      ? landed
      : { outcome: 'failed', reason: 'check=plan', room: landed.room };
  }
  const count = await twinShareLinks(env, doc.id, spreadsheetId, now);
  console.info(`[sheets-migrate] links.twinned ${doc.id} count=${count}`);
  return landed;
}
