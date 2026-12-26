// diagrams — metadata row (name, owner, sharing flag, folder,
// timestamps) plus the copy operation. Tab content lives in tabs.ts;
// the read DTO joins owner display info from participants.

import type { DocumentCopy } from '../document-room/document-content';
import type { CopiedReviewChoice } from '@livedoc/text-documents';
import { readItemTypeCatalogue, type ItemTypeCatalogue } from '@livedoc/items';
import { snapshotKeys } from './snapshot-keys';
import type { DocumentDTO, DocumentEnv, DocumentSummary, Env, ParticipantDTO } from '../types';
import { allowanceLeft } from '../blob-store/allowance';
import {
  blobGiveBytes,
  blobGiveCopyStatements,
  blobGiveOwnerChangeStatement,
  blobKeysOfTabData,
  logBlobsGiven,
} from './blob-gives';
import { imageGrantCopyStatements, imageGrantOwnerChangeStatement } from './image-grants';
import { documentRemovalStatements } from './document-removal';
import { purgeRooms } from '../room-purge-client';
import { partSharedTabs } from '../room-share-client';
import {
  docStatsSql,
  spreadsheetSql,
  textDocumentSql,
  pdfFactsSql,
  firstTabCountSql,
  isEmptyCount,
  type ContentSummary,
} from './content-summary';
import { readDocumentStats } from './tab-stats';
import { imageRefIdsFromData } from '../image-refs/extract';
import { documentRoom } from '../document-room/document-client';
import type { AccessLevel, PdfDocumentFacts, RecordedIntent } from '@livedoc/api-schema';
import { readRecordedIntent, type RecordedIntentRow } from '../document-intent-row';
import {
  NOTEBOOK_COLS,
  notebookJson,
  readNotebookColumns,
  type NotebookColumns,
} from './notebook-origin';

type DocumentRow = {
  id: string;
  owner_id: string;
  name: string;
  shareable: number;
  folder_id: string | null;
  team_id: string | null;
  // Provenance (docs/specs/013-workspace/folders.md): null = user-made; 'ai' / 'mcp' = generated.
  source: string | null;
  saved_at: number;
  created_at: number;
  // Derived via subquery in the SELECT; first (oldest) share_links
  // row for this document, or NULL when no share links exist. Replaces
  // the legacy diagrams.share_code column dropped in migration 0008.
  share_code: string | null;
} & RecordedIntentRow;

// The document read's row: its owner's name and colour ride along (OWNER_COLS), null with no participant row.
type OpenedDocumentRow = DocumentRow &
  NotebookColumns & {
    owner_name?: string | null;
    owner_color?: string | null;
    // Copy out (docs/specs/013-workspace/copy-out.md): 1 on, 0 off.
    viewers_copy_out?: number;
  };

export type SummaryRow = DocumentRow & {
  first_tab_count: number | null;
  doc_stats: string | null;
  spreadsheet: number | null;
  text_document: number | null;
  // JSON text of the summary's `pdf`, absent from rows read without it.
  pdf?: string | null;
};

async function rowToDocument(env: Env, row: OpenedDocumentRow): Promise<DocumentDTO> {
  // The owner's name and colour came with the row, so visitors can render "Owner: <name>" without waiting for the
  // owner to come online in the realtime room; null when the owner has no participant row yet (the UI hides the
  // badge). The tabs, deck and catalogue are content: one call to the document's room, a local call when this
  // already runs inside it (document-client.ts).
  const outline = await documentRoom(env, row.id).outline();
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    tabs: outline.tabs,
    shareable: row.shareable === 1,
    shareCode: row.share_code,
    folderId: row.folder_id,
    teamId: row.team_id ?? null,
    source: (row.source as DocumentDTO['source']) ?? null,
    presentation: outline.presentation,
    itemTypes: readItemTypeCatalogue(outline.itemTypes),
    itemTypesRev: outline.itemTypesRev,
    workbook: outline.workbook,
    // The room's last save is ahead of D1's copy until its outbox pushes it.
    savedAt: Math.max(row.saved_at, outline.savedAt),
    createdAt: row.created_at,
    ownerName: row.owner_name ?? null,
    ownerColor: row.owner_color ?? null,
    viewersCopyOut: row.viewers_copy_out !== 0,
    ...readNotebookColumns(row.id, row),
    ...readRecordedIntent(row),
  };
}

// Derives the primary share code via a correlated subquery on
// share_links. ORDER BY created_at ASC + LIMIT 1 keeps the result
// stable across calls; "primary" is the oldest link the owner has
// minted for the document.
const SHARE_CODE_EXPR =
  '(SELECT code FROM share_links WHERE share_links.document_id = documents.id ORDER BY created_at ASC LIMIT 1) AS share_code';
// `opens_in`, `tab_kind`, `template_family`: the recorded creation intent (migration 0062).
const INTENT_COLS = 'opens_in, tab_kind, template_family';
const DOCUMENT_COLS = `id, owner_id, name, shareable, folder_id, team_id, source, ${INTENT_COLS}, saved_at, created_at, viewers_copy_out, ${NOTEBOOK_COLS}, ${SHARE_CODE_EXPR}`;
// The owner's name and colour, each a seek on the participant's primary key, in the document's own read rather than
// a second round trip after it (docs/specs/016-platform/web-performance.md "The api").
const OWNER_COLS =
  '(SELECT name FROM participants WHERE participants.id = documents.owner_id) AS owner_name, ' +
  '(SELECT color FROM participants WHERE participants.id = documents.owner_id) AS owner_color';
// The list projection reads the content summary the room pushed (content-summary.ts), never a room.
export const DOCUMENT_SUMMARY_COLS = `id, owner_id, name, shareable, folder_id, team_id, source, ${INTENT_COLS}, saved_at, created_at, ${SHARE_CODE_EXPR}, ${firstTabCountSql('documents.id')}, ${docStatsSql('documents.id')}, ${spreadsheetSql('documents.id')}, ${textDocumentSql('documents.id')}, ${pdfFactsSql('documents.id')}`;

// Gate-only projection: the columns access checks need (owner + team +
// name for notifications) in ONE query — no participant join, no tab
// summaries, no share-code subquery. getDocument costs 3 queries; the
// room-ticket mint and WS upgrade run on every room join and use none
// of the extra data.
//
// Both document reads see LIVE documents only: a trashed one reads as missing
// (docs/specs/013-workspace/trash.md, "fail closed"). A door that owes an
// authorised caller the deleted state asks getTrashedDocumentMeta on a miss.
export type DocumentMeta = { id: string; ownerId: string; teamId: string | null; name: string };

export async function getDocumentMeta(env: Env, id: string): Promise<DocumentMeta | null> {
  const row = await env.DB.prepare(
    'SELECT id, owner_id, team_id, name FROM documents WHERE id = ? AND trashed_at IS NULL',
  )
    .bind(id)
    .first<{ id: string; owner_id: string; team_id: string | null; name: string }>();
  return row
    ? { id: row.id, ownerId: row.owner_id, teamId: row.team_id ?? null, name: row.name }
    : null;
}

// Copy out (docs/specs/013-workspace/copy-out.md): whether the document's Viewers and Participants may download, print,
// make a copy and copy. A document missing (or trashed) reads as on: its door refuses it on its own terms first.
export async function readViewersCopyOut(env: Env, id: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT viewers_copy_out FROM documents WHERE id = ?1')
    .bind(id)
    .first<{ viewers_copy_out: number }>();
  return row?.viewers_copy_out !== 0;
}

export async function setViewersCopyOut(env: Env, id: string, open: boolean): Promise<void> {
  await env.DB.prepare('UPDATE documents SET viewers_copy_out = ?2 WHERE id = ?1')
    .bind(id, open ? 1 : 0)
    .run();
}

// Thumbnail projection (docs/specs/006-document/document-snapshots.md): what the
// snapshot route needs to gate access AND decide cache freshness, in ONE
// query. getDocument (3 queries) plus a separate thumb_rendered_at read put
// four dependent D1 round trips in front of every Explorer preview, even a
// fresh cache hit; this is one.
export type DocumentThumbMeta = {
  id: string;
  ownerId: string;
  teamId: string | null;
  name: string;
  savedAt: number;
  thumbRenderedAt: number | null;
};

export async function getDocumentThumbMeta(
  env: Env,
  id: string,
): Promise<DocumentThumbMeta | null> {
  const row = await env.DB.prepare(
    'SELECT id, owner_id, team_id, name, saved_at, thumb_rendered_at FROM documents WHERE id = ? AND trashed_at IS NULL',
  )
    .bind(id)
    .first<{
      id: string;
      owner_id: string;
      team_id: string | null;
      name: string;
      saved_at: number;
      thumb_rendered_at: number | null;
    }>();
  return row
    ? {
        id: row.id,
        ownerId: row.owner_id,
        teamId: row.team_id ?? null,
        name: row.name,
        savedAt: row.saved_at,
        thumbRenderedAt: row.thumb_rendered_at ?? null,
      }
    : null;
}

// A document's card types alone, for a snapshot that draws its cards (a board, a Sheet's CARD formulas): the
// thumbnail route's one read (getDocumentThumbMeta) leaves the catalogue out, as most previews are cache hits that
// never draw. Null for a document with no catalogue, or none at all. Read from the room's document row.
export async function getDocumentItemTypes(
  env: DocumentEnv,
  id: string,
): Promise<ItemTypeCatalogue | null> {
  const row = await env.DOCUMENT_DB.prepare('SELECT item_types FROM document WHERE id = ?')
    .bind(id)
    .first<{ item_types: string | null }>();
  return readItemTypeCatalogue(row?.item_types ?? null);
}

// A document's card types with their revision, for the card routes: read from the room's document row, so a card
// request reads D1 only for its gate (getDocumentMeta).
export async function getDocumentItemTypesAtRev(
  env: DocumentEnv,
  id: string,
): Promise<{ itemTypes: ItemTypeCatalogue | null; itemTypesRev: number }> {
  const row = await env.DOCUMENT_DB.prepare(
    'SELECT item_types, item_types_rev FROM document WHERE id = ?',
  )
    .bind(id)
    .first<{ item_types: string | null; item_types_rev: number }>();
  return {
    itemTypes: readItemTypeCatalogue(row?.item_types ?? null),
    itemTypesRev: row?.item_types_rev ?? 0,
  };
}

export async function getDocument(env: Env, id: string): Promise<DocumentDTO | null> {
  const row = await env.DB.prepare(
    `SELECT ${DOCUMENT_COLS}, ${OWNER_COLS} FROM documents WHERE id = ? AND trashed_at IS NULL`,
  )
    .bind(id)
    .first<OpenedDocumentRow>();
  return row ? rowToDocument(env, row) : null;
}

// The reader's own participant row, as one JSON value: a key seek riding the document's query.
const READER_COL =
  "(SELECT json_object('id', id, 'name', name, 'color', color, 'createdAt', created_at, 'pictureUrl', picture_url) " +
  'FROM participants WHERE participants.id = ?) AS reader';

// The editor's open of a document (docs/specs/016-platform/web-performance.md "The open is one read"): the
// document's row with its owner's display, and the reader's own participant row, in one D1 round trip. `reader` is
// null when they have no row yet.
export async function getDocumentForOpen(
  env: Env,
  id: string,
  readerId: string,
): Promise<{ document: DocumentDTO; reader: ParticipantDTO | null } | null> {
  const row = await env.DB.prepare(
    `SELECT ${DOCUMENT_COLS}, ${OWNER_COLS}, ${READER_COL} FROM documents WHERE id = ? AND trashed_at IS NULL`,
  )
    .bind(readerId, id)
    .first<OpenedDocumentRow & { reader: string | null }>();
  if (!row) return null;
  const reader = row.reader ? (JSON.parse(row.reader) as ParticipantDTO) : null;
  return { document: await rowToDocument(env, row), reader };
}

export function rowToSummary(row: SummaryRow): DocumentSummary {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    shareable: row.shareable === 1,
    shareCode: row.share_code,
    folderId: row.folder_id,
    teamId: row.team_id ?? null,
    source: (row.source as DocumentSummary['source']) ?? null,
    ...readRecordedIntent(row),
    savedAt: row.saved_at,
    createdAt: row.created_at,
    empty: isEmptyCount(row.first_tab_count),
    stats: readDocumentStats(row.doc_stats),
    ...(row.spreadsheet === 1 ? { spreadsheet: true as const } : {}),
    ...(row.text_document === 1 ? { textDocument: true as const } : {}),
    ...readPdfFacts(row.pdf),
  };
}

// The summary's `pdf`, as the room wrote it; anything else reads as none.
function readPdfFacts(text: string | null | undefined): { pdf?: PdfDocumentFacts } {
  if (!text) return {};
  try {
    const value = JSON.parse(text) as Partial<PdfDocumentFacts>;
    if (typeof value.pages !== 'number') return {};
    return {
      pdf: {
        pages: value.pages,
        ...(value.signed === true ? { signed: true as const } : {}),
        ...(value.protected === true ? { protected: true as const } : {}),
        ...(value.unreadable === true ? { unreadable: true as const } : {}),
      },
    };
  } catch {
    return {};
  }
}

// Personal library only (docs/specs/013-workspace/team-shared-documents.md): a document moved into a team's
// shared library leaves the owner's personal lists and renders on
// the team page instead.
export async function listDocumentsByOwner(env: Env, ownerId: string): Promise<DocumentSummary[]> {
  const result = await env.DB.prepare(
    `SELECT ${DOCUMENT_SUMMARY_COLS} FROM documents WHERE owner_id = ? AND team_id IS NULL AND trashed_at IS NULL ORDER BY saved_at DESC`,
  )
    .bind(ownerId)
    .all<SummaryRow>();
  return (result.results ?? []).map(rowToSummary);
}

// One team's shared library (docs/specs/013-workspace/team-shared-documents.md), any owner.
export async function listDocumentsByTeam(env: Env, teamId: string): Promise<DocumentSummary[]> {
  const result = await env.DB.prepare(
    `SELECT ${DOCUMENT_SUMMARY_COLS} FROM documents WHERE team_id = ? AND trashed_at IS NULL ORDER BY saved_at DESC`,
  )
    .bind(teamId)
    .all<SummaryRow>();
  return (result.results ?? []).map(rowToSummary);
}

// Metadata upsert only — document name, sharing state, owner id, and
// timestamps. Tabs live in their own table now (see upsertTab /
// reorderTabs / deleteTab). Used both by the new metadata-only PUT
// /documents/:id and by the create endpoint.
// Write-side meta upsert. Read-derived fields (`tabs`, `ownerName`,
// `ownerColor`) are pruned from the input shape since none of them
// are stored on the documents row directly — tabs live in their own
// table, owner info comes via a participants join on read.
export async function upsertDocumentMeta(
  env: Env,
  // The recorded creation intent (docs/specs/013-workspace/default-folders.md "Recorded intent")
  // rides the same shape: written by the INSERT, never by the update.
  d: Omit<
    DocumentDTO,
    | 'tabs'
    | 'ownerName'
    | 'ownerColor'
    | 'presentation'
    | 'itemTypes'
    | 'itemTypesRev'
    | 'notebookOrigin'
    | 'notebookNotes'
    | keyof RecordedIntent
  > &
    Partial<RecordedIntent> &
    Partial<Pick<DocumentDTO, 'notebookOrigin' | 'notebookNotes'>> & {
      contentSummary?: ContentSummary;
      // What the new document's content comes to, until its room says what it holds.
      roomBytes?: number;
    },
): Promise<void> {
  // `shareCode` is intentionally absent from the INSERT — it now
  // lives only in share_links. The DTO field is read-only (derived
  // via subquery on selects).
  // `owner_id` is written by the INSERT alone: a rename that read the document before it changed hands would give it
  // back. Changing it is setDocumentFolder's, the team's (db/teams.ts) and the sign-in's (db/account.ts).
  // `source` (provenance, docs/specs/013-workspace/folders.md) is written on INSERT but deliberately
  // absent from the DO UPDATE SET, so it's set once at create time and
  // never rewritten by a later metadata upsert (rename / autosave / move).
  // The slide deck and the type catalogue are content, in the document's room (document-create.ts).
  // `content_summary` is the room's first summary, written with the row so a new row never reads empty;
  // a re-commit takes the room's newer one, and a rename (no summary) keeps what is there.
  // `folder_id` and `team_id` are the placement, written by the INSERT that creates the row
  // (docs/specs/013-workspace/folders.md "Placement on create") and never by the DO UPDATE: a
  // re-commit keeps its place, and moving is setDocumentFolder's job.
  // `opens_in`, `tab_kind` and `template_family` are the recorded creation intent, written here once
  // and never by the DO UPDATE, so nothing after the create re-derives or rewrites them. So are `notebook_origin` and
  // `notebook_notes` (docs/specs/020-import-export/remarkable-import.md "Notebook origin"): a PUT rewrites them.
  await env.DB.prepare(
    `INSERT INTO documents (id, owner_id, name, shareable, folder_id, team_id, source, content_summary, saved_at, created_at, opens_in, tab_kind, template_family, notebook_origin, notebook_notes, room_bytes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       content_summary = COALESCE(excluded.content_summary, content_summary),
       saved_at = excluded.saved_at`,
  )
    .bind(
      d.id,
      d.ownerId,
      d.name,
      d.shareable ? 1 : 0,
      d.folderId,
      d.teamId ?? null,
      d.source ?? null,
      d.contentSummary ? JSON.stringify(d.contentSummary) : null,
      d.savedAt,
      d.createdAt,
      d.opensIn ?? null,
      d.tabKind ?? null,
      d.templateFamily ?? null,
      notebookJson(d.notebookOrigin),
      notebookJson(d.notebookNotes),
      d.roomBytes ?? 0,
    )
    .run();
}

// Slide deck write (docs/specs/012-collaboration/presentation-mode.md). Its OWN statement rather than a field on
// upsertDocumentMeta, for the same reason folder / team placement has one: the
// meta upsert runs on every rename and autosave, and a deck must never be
// rewritten by a caller that was not thinking about the deck. Passing null
// clears it, which is what the client sends when the last slide is deleted.
export async function setDocumentPresentation(
  env: DocumentEnv,
  id: string,
  presentation: string | null,
): Promise<void> {
  await env.DOCUMENT_DB.prepare(`UPDATE document SET presentation = ?, saved_at = ? WHERE id = ?`)
    .bind(presentation, Date.now(), id)
    .run();
}

// Type catalogue write (docs/specs/026-plan/item-types.md "Storage and sync"): its own statement, as
// the deck's, so no meta save can rewrite it. `itemTypes` is already validated; null puts back the
// default types. Raises the catalogue's revision; with `expectedRev` it lands only while the stored
// revision is that one. Returns the new revision, or null when the stored one had moved on.
export async function setDocumentItemTypes(
  env: DocumentEnv,
  id: string,
  itemTypes: ItemTypeCatalogue | null,
  expectedRev?: number,
): Promise<number | null> {
  const row = await env.DOCUMENT_DB.prepare(
    `UPDATE document SET item_types = ?, item_types_rev = item_types_rev + 1, saved_at = ?
      WHERE id = ? AND (? IS NULL OR item_types_rev = ?) RETURNING item_types_rev`,
  )
    .bind(
      itemTypes ? JSON.stringify(itemTypes) : null,
      Date.now(),
      id,
      expectedRev ?? null,
      expectedRev ?? null,
    )
    .first<{ item_types_rev: number }>();
  return row?.item_types_rev ?? null;
}

// Placement write (docs/specs/013-workspace/folders.md + docs/specs/013-workspace/team-shared-documents.md): folder and team scope move
// together in one UPDATE so a document can never point at a folder in
// a scope it isn't in. `newOwnerId` transfers ownership in the same
// write: a joined member moving a team document out into their own
// personal library becomes its owner (docs/specs/013-workspace/team-shared-documents.md), and folders are
// owner-scoped so the row must follow them. Omit to keep the owner.
//
// The folder's existence and scope are checked INSIDE the UPDATE, not only by the caller's read
// beforehand: a folder deleted (or moved to the other space) between that read and this write would
// otherwise leave the document filed under a folder that is gone. Answers whether the row changed;
// false means the folder (or the document) is not there any more, and the caller answers 404.
export async function setDocumentFolder(
  env: Env,
  id: string,
  folderId: string | null,
  teamId: string | null = null,
  newOwnerId?: string,
): Promise<boolean> {
  const owner = newOwnerId ?? null;
  const update = env.DB.prepare(
    `UPDATE documents SET folder_id = ?2, team_id = ?3, owner_id = COALESCE(?4, owner_id)
     WHERE id = ?1
       AND (?2 IS NULL OR EXISTS (
         SELECT 1 FROM folders f
         WHERE f.id = ?2
           AND f.team_id IS ?3
           AND (?3 IS NOT NULL OR f.owner_id = COALESCE(?4, documents.owner_id))
       ))`,
  ).bind(id, folderId, teamId, owner);
  if (newOwnerId === undefined) {
    const res = await update.run();
    return (res.meta.changes ?? 0) > 0;
  }
  // An owner change: the previous owner's images in it keep serving once it is the new owner's, granted in
  // the same batch (a refused move leaves only a redundant grant, the old owner still owning it). The files it
  // holds are the new owner's too, given as rows (docs/specs/006-document/blob-store.md "A row is given").
  const [given, , res] = await env.DB.batch([
    blobGiveOwnerChangeStatement(env, newOwnerId, 'd.id = ?3', [id], Date.now()),
    imageGrantOwnerChangeStatement(
      env,
      'd.id = ?2 AND d.owner_id <> ?3',
      [id, newOwnerId],
      Date.now(),
    ),
    update,
  ]);
  logBlobsGiven(given?.meta.changes ?? 0, 'owner', id);
  if ((res?.meta.changes ?? 0) === 0) return false;
  await partSharedTabs(env, [id]);
  return true;
}

// Toggle the shareable flag on a document. The actual codes live in
// share_links (managed by createShareLink / deleteShareLink); this
// helper only flips the boolean that gates the realtime room + the
// share-code resolver.
export async function setDocumentShare(env: Env, id: string, shareable: boolean): Promise<void> {
  await env.DB.prepare('UPDATE documents SET shareable = ? WHERE id = ?')
    .bind(shareable ? 1 : 0, id)
    .run();
}

// Share password (docs/specs/013-workspace/share-password.md). The column holds a PBKDF2 hash
// (auth/share-password-hash.ts), or a plain-text value saved before hashing
// shipped, which the first correct entry rewrites. NULL / empty means the
// document has no password. Kept OUT of the document DTO columns
// (DOCUMENT_COLS) and never returned by any route; only the share-access
// check reads it.
export async function getDocumentSharePassword(env: Env, id: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT share_password FROM documents WHERE id = ?')
    .bind(id)
    .first<{ share_password: string | null }>();
  const value = row?.share_password ?? null;
  // An all-whitespace value counts as "no password" so a stray space
  // can't lock a document in a way the owner can't see in the dialog.
  return value && value.trim() ? value : null;
}

// `stored` is what the column should hold: a hash from hashSharePassword, or
// null to clear. The route hashes; this layer never sees a plain password.
export async function setDocumentSharePassword(
  env: Env,
  id: string,
  stored: string | null,
): Promise<void> {
  await env.DB.prepare('UPDATE documents SET share_password = ? WHERE id = ?')
    .bind(stored, id)
    .run();
}

// Rewrite a legacy plain-text value as its hash, only if the column still
// holds that exact value: an owner who changed the password meanwhile wins.
export async function upgradeDocumentSharePassword(
  env: Env,
  id: string,
  from: string,
  to: string,
): Promise<void> {
  await env.DB.prepare(
    'UPDATE documents SET share_password = ? WHERE id = ? AND share_password = ?',
  )
    .bind(to, id, from)
    .run();
}

// The immediate hard delete of one document, which only Take Offline uses now:
// every other delete moves the document to the Trash, and its purge runs
// purgeDocuments (docs/specs/013-workspace/trash.md). A tab another document
// still holds survives either.
export async function deleteDocument(env: Env, id: string): Promise<void> {
  await env.DB.batch(documentRemovalStatements(env, { column: 'id', value: id }, Date.now()));
  // The room's storage too: an Offline document keeps nothing on the server. Best effort.
  await purgeRooms(env, [id]);
  // Drop the cached SVG snapshot (docs/specs/006-document/document-snapshots.md) alongside the row so a
  // deleted document doesn't leave an orphaned R2 object behind. Best
  // effort: a missing binding or a missing object is a no-op, and a
  // failure here must never fail the delete itself.
  if (env.IMAGES) await env.IMAGES.delete(snapshotKeys(id)).catch(() => {});
}

// When the cached snapshot was last rendered (docs/specs/006-document/document-snapshots.md), or null when it
// never has been. The render-on-read path compares this against the
// document's saved_at to decide whether the R2 object is still fresh.
export async function getThumbRenderedAt(env: Env, id: string): Promise<number | null> {
  const row = await env.DB.prepare('SELECT thumb_rendered_at FROM documents WHERE id = ?')
    .bind(id)
    .first<{ thumb_rendered_at: number | null }>();
  return row?.thumb_rendered_at ?? null;
}

// Stamp the snapshot with the save it was drawn from (docs/specs/006-document/document-snapshots.md). Called after a
// successful R2 write so the next read streams the cached bytes instead
// of re-rendering, until a newer save.
export async function markThumbRendered(env: Env, id: string, drawnFrom: number): Promise<void> {
  await env.DB.prepare('UPDATE documents SET thumb_rendered_at = ? WHERE id = ?')
    .bind(drawnFrom, id)
    .run();
}

// "Copy this document to my own files": duplicates the source document under a brand-new id owned by
// `newOwnerId` (docs/specs/006-document/document-storage.md, Copy). Carries the name given,
// the source's recorded creation intent (read in the same statement, never re-derived,
// docs/specs/013-workspace/default-folders.md "Recorded intent") and every tab's content; deliberately not its share
// links or its shareable flag, so the copy reads as the copier's own clean workspace.
//
// The source's room exports its content, the copy's D1 row is written with the placement grants it carries (the
// copy may serve what its source could), then the copy's room imports the content and answers the first summary.
// An import that fails takes the new row back; the source is untouched. The caller has authorised the copy.
/** A copy refused because the files it would give pass the copier's allowance; `leftBytes` is what is left. */
export class CopyUsageExceeded extends Error {
  readonly leftBytes: number;
  constructor(leftBytes: number) {
    super('usage_exceeded');
    this.leftBytes = leftBytes;
  }
}

// The copy's content, its spreadsheet naming the cards' document only when the copier may.
async function withCardsNamed(
  copy: DocumentCopy,
  mayName: (cardsDocument: string) => Promise<boolean>,
): Promise<DocumentCopy> {
  if (!copy.workbook) return copy;
  const { cardsDocument, ...settings } = JSON.parse(String(copy.workbook.settings)) as Record<
    string,
    unknown
  >;
  if (typeof cardsDocument !== 'string' || (await mayName(cardsDocument))) return copy;
  return { ...copy, workbook: { ...copy.workbook, settings: JSON.stringify(settings) } };
}

export async function copyDocument(
  env: Env,
  sourceId: string,
  newId: string,
  newOwnerId: string,
  newName: string,
  // A tab-scoped visitor's copy (docs/specs/013-workspace/tab-scoped-share-links.md) takes their tab only.
  onlyTabId: string | null = null,
  // A copy by anyone but the source's owner: its comments keep only the copier's own author ids, as
  // the tab read serves them (redactCommentAuthorIds). An author id is a guest's credential.
  redactAuthorsFor: string | null = null,
  // A Viewer's copy: its text documents carry no comment and no suggestion's author (review.md "What a Viewer receives").
  // Below Editor, a copy leaves hidden layers out (layers.md "Who takes a hidden layer").
  copierLevel: AccessLevel = 'edit',
  // The Copy document dialog's choices (docs/specs/034-text-documents/files-and-print.md "Make a copy"): the copier's
  // own folder (any other files the copy at the root), and what a text document keeps of its review (null: all).
  chosen: { folderId?: string | null; review?: CopiedReviewChoice | null } = {},
  // Whether the copier may open the cards' document a spreadsheet's copy would name (docs/specs/029-sheets/plan-links.md
  // "Who names the cards' document"); not asked, the copy names none.
  mayNameCards: (cardsDocument: string) => Promise<boolean> = async () => false,
): Promise<DocumentDTO | null> {
  const exported = await documentRoom(env, sourceId).exportCopy(
    onlyTabId,
    redactAuthorsFor,
    copierLevel,
    chosen.review ?? null,
  );
  if (!exported) return null;
  const content = await withCardsNamed(exported, mayNameCards);
  const now = Date.now();
  const images = [...new Set(content.tabs.flatMap((t) => imageRefIdsFromData(t.data)))];
  // The files the copy's tabs name are the copier's too, given as rows, never bytes
  // (docs/specs/006-document/blob-store.md "A row is given"); refused before anything is made when they would pass
  // the copier's allowance.
  const blobs = [...new Set(content.tabs.flatMap((t) => blobKeysOfTabData(t.data)))];
  const adds = await blobGiveBytes(env, sourceId, newOwnerId, blobs);
  const left = adds > 0 ? await allowanceLeft(env, newOwnerId) : null;
  if (left !== null && adds > left) throw new CopyUsageExceeded(left);
  const [inserted, ...rest] = await env.DB.batch([
    env.DB.prepare(
      // The copy holds its content once more: it is asked for whole, before its room is made.
      `INSERT INTO documents (id, owner_id, name, shareable, folder_id, saved_at, created_at, room_bytes, ${INTENT_COLS})
       SELECT ?1, ?2, ?3, 0,
              (SELECT f.id FROM folders f WHERE f.id = ?7 AND f.owner_id = ?2 AND f.team_id IS NULL),
              ?4, ?5, MAX(room_bytes, ?8), ${INTENT_COLS} FROM documents WHERE id = ?6 AND trashed_at IS NULL`,
    ).bind(
      newId,
      newOwnerId,
      newName,
      now,
      now,
      sourceId,
      chosen.folderId ?? null,
      content.tabs.reduce((sum, tab) => sum + tab.data.length, 0),
    ),
    ...imageGrantCopyStatements(env, sourceId, newId, images, now),
    ...blobGiveCopyStatements(env, sourceId, newOwnerId, blobs, now),
  ]);
  if ((inserted?.meta?.changes ?? 0) === 0) return null;
  if (blobs.length > 0) logBlobsGiven(rest.at(-1)?.meta.changes ?? 0, 'copy', newId);
  let summary: ContentSummary;
  try {
    summary = await documentRoom(env, newId).importCopy(content);
  } catch (error) {
    console.warn('[documents] copy import failed', { sourceId, newId, error: String(error) });
    await env.DB.batch(documentRemovalStatements(env, { column: 'id', value: newId }, Date.now()));
    await purgeRooms(env, [newId]);
    throw error;
  }
  await env.DB.prepare('UPDATE documents SET content_summary = ? WHERE id = ?')
    .bind(JSON.stringify(summary), newId)
    .run();
  return await getDocument(env, newId);
}

// docs/specs/014-identity/transactional-email.md (#6): total documents owned by `ownerId`, for the milestone check on
// create. Counts all of an owner's documents (a cheap indexed COUNT).
export async function countDocumentsByOwner(env: Env, ownerId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM documents WHERE owner_id = ?')
    .bind(ownerId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// docs/specs/014-identity/transactional-email.md (#1) throttle: claim the right to email the owner about a new comment
// on this document, at most once per window. Atomic conditional UPDATE so a burst
// of concurrent comment saves can't each fire an email. `cutoff` = now - window;
// returns false when we already emailed within the window.
export async function claimCommentNotify(
  env: Env,
  documentId: string,
  now: number,
  cutoff: number,
): Promise<boolean> {
  const res = await env.DB.prepare(
    'UPDATE documents SET comment_notified_at = ? WHERE id = ? AND (comment_notified_at IS NULL OR comment_notified_at < ?)',
  )
    .bind(now, documentId, cutoff)
    .run();
  return res.meta.changes === 1;
}

// docs/specs/014-identity/profile-and-email-notifications.md (a) throttle: claim the right to email the owner that
// someone joined this document, at most once per window. The same atomic conditional UPDATE as
// claimCommentNotify, on its own column, so a join and a comment never spend each other's window.
export async function claimJoinNotify(
  env: Env,
  documentId: string,
  now: number,
  cutoff: number,
): Promise<boolean> {
  const res = await env.DB.prepare(
    'UPDATE documents SET join_notified_at = ? WHERE id = ? AND (join_notified_at IS NULL OR join_notified_at < ?)',
  )
    .bind(now, documentId, cutoff)
    .run();
  return res.meta.changes === 1;
}
