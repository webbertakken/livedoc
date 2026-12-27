// What a document's room pushes to D1 (docs/specs/006-document/document-storage.md "The outbox"). The room's
// triggers key `outbox` in the transaction of every write (document-schema.ts); the room's
// alarm drains it on idle. A drain reads the keys, builds one D1 batch per unit (each tab its own, then the document
// unit: summary, images, cards, items), runs at most PUSH_CONCURRENCY at once and deletes exactly the keys whose unit
// landed, by the ids it read: a key written again meanwhile has a new id and stays for the next drain.
//
// Every D1 write is guarded by the document's D1 row (G2), so a drain racing a purge writes nothing. Every unit is a
// full replace of what it derives, so D1's rows are safe to drop and refill.

import type { CollabAnchor } from '@livedoc/api-schema';
import {
  collabIndexRowsFromElements,
  isBlobKey,
  pdfTabOf,
  type BlobKey,
  type CollabIndexRows,
  type Element,
} from '@livedoc/document';
import { tabSearchText } from '@livedoc/document-views';
import { itemsSearchText } from '@livedoc/items';
import { tabBlobHolds } from '../blob-store/tab-blobs';
import { previousStoredFiles, type PreviousStoredFile } from '../pdf-documents/pdf-previous';
import {
  clearOldestSearchTexts,
  contentSearchStatements,
  ITEMS_SEARCH_KEY,
} from '../db/content-search';
import { listItems } from '../db/items';
import { readSheetSearchInputs } from '../db/sheet-search-inputs';
import { HOLDS_RETRY_MS } from '../holds/untold';
import { versionHolds, versionsTold } from '../live-versions/version-holds';
import { refreshLiveTabDigest } from '../live-tabs/live-tab-digest';
import { readLiveTabStateAt } from '../live-tabs/live-tab-store';
import { liveTabKindOfTab } from '../live-tabs/live-tab-kinds';
import type { LiveTabDigest } from '../live-tabs/live-tab-kind';
import { documentHeldImages } from '../db/image-holds';
import { imageGrantPlacementStatements } from '../db/image-grants';
import { formLinkShown } from '../forms/form-link-shown';
import {
  allTold,
  askUnit,
  rowsBytes,
  tell,
  telling,
  tellUnit,
  unitAdmitted,
  type Telling,
} from '../kept-bytes/kept-units';
import type { DocumentEnv } from '../types';
import { contentSummaryOf } from './content-summary';
import { CARD_THREADS_TAB, readInboxCards } from './inbox-cards';
import { keyOwners, resolveCollabKeys, rowKeys } from './collab-key-owners';
import { sheetThreadCollab } from './sheet-thread-collab';

// Tab units one drain pushes; the rest go in the next drain, straight after.
export const DRAIN_TABS = 50;
// D1 batches in flight at once: Workers' six open connections.
export const PUSH_CONCURRENCY = 6;
// A bound JSON array stays under D1's 2 MB per value.
export const JSON_CHUNK_BYTES = 1_000_000;

type OutboxKind = 'summary' | 'tab' | 'cards' | 'items' | 'images';
type OutboxRow = { id: number; kind: OutboxKind; key: string };

export type DrainResult = {
  // Keys pushed and deleted.
  keys: number;
  // Units whose batch landed.
  units: number;
  // Units whose batch failed: their keys stay.
  failed: number;
  // Keys were left for the next drain (more than DRAIN_TABS tabs).
  more: boolean;
};

const EXISTS_DOCUMENT = 'EXISTS (SELECT 1 FROM documents WHERE id = ?1)';

// `rows` as JSON arrays of at most JSON_CHUNK_BYTES each.
export function jsonChunks(rows: readonly unknown[]): string[] {
  const chunks: string[] = [];
  let part: string[] = [];
  let size = 2;
  for (const row of rows) {
    const text = JSON.stringify(row);
    if (part.length > 0 && size + text.length + 1 > JSON_CHUNK_BYTES) {
      chunks.push(`[${part.join(',')}]`);
      part = [];
      size = 2;
    }
    part.push(text);
    size += text.length + 1;
  }
  if (part.length > 0) chunks.push(`[${part.join(',')}]`);
  return chunks;
}

// ---------- The document unit -----------------------------------------------------------------------------

// A room's size is told in steps, so an ordinary save, which moves it by a page or two, counts nothing anew.
const ROOM_BYTES_STEP = 262_144;

async function summaryStatements(
  env: DocumentEnv,
  documentId: string,
  databaseBytes: number,
): Promise<D1PreparedStatement[]> {
  const summary = await contentSummaryOf(env, documentId);
  const row = await env.DOCUMENT_DB.prepare('SELECT saved_at FROM document WHERE id = ?')
    .bind(documentId)
    .first<{ saved_at: number }>();
  return [
    env.DB.prepare(
      `UPDATE documents SET content_summary = ?2, saved_at = MAX(saved_at, ?3),
              room_bytes = CASE WHEN ?4 > 0 THEN ?4 ELSE room_bytes END
        WHERE id = ?1`,
    ).bind(
      documentId,
      JSON.stringify(summary),
      row?.saved_at ?? 0,
      Math.ceil(databaseBytes / ROOM_BYTES_STEP) * ROOM_BYTES_STEP,
    ),
  ];
}

// Something the document's versions hold could not be read: what it told before stands, the sweeps wait for its owner's
// images and files, and its room is asked again (untold-holds.ts).
const untoldStatement = (env: DocumentEnv, documentId: string, now: number): D1PreparedStatement =>
  env.DB.prepare('UPDATE documents SET holds_ask_at = ?2 WHERE id = ?1').bind(
    documentId,
    now + HOLDS_RETRY_MS,
  );

// Everything the document holds of the image store (docs/specs/009-elements/images.md "What holds an image"), each
// image with whether it is shown now, then the grants its images' owners are entitled to now ("Placement grants").
async function imagesStatements(
  env: DocumentEnv,
  documentId: string,
  now: number,
): Promise<D1PreparedStatement[]> {
  const { images, whole } = await documentHeldImages(env, documentId);
  const ids = images.map((image) => image.id);
  return [
    whole
      ? env.DB.prepare(
          `DELETE FROM document_images
            WHERE document_id = ?1 AND image_id NOT IN (SELECT value FROM json_each(?2))`,
        ).bind(documentId, JSON.stringify(ids))
      : untoldStatement(env, documentId, now),
    ...jsonChunks(images).map((chunk) =>
      env.DB.prepare(
        `INSERT INTO document_images (document_id, image_id, shown)
         SELECT ?1, value ->> '$.id', value ->> '$.shown' FROM json_each(?2) WHERE ${EXISTS_DOCUMENT}
         ON CONFLICT (document_id, image_id) DO UPDATE SET shown = excluded.shown WHERE shown <> excluded.shown`,
      ).bind(documentId, chunk),
    ),
    ...imageGrantPlacementStatements(env, documentId, ids, now),
    // Never refused: an image nothing says is in use is swept.
    tellUnit(env, { documentId, unit: 'images', bytes: rowsBytes(ids) }),
  ];
}

// The Inbox's Plan cards and their threads (docs/specs/013-workspace/inbox.md §2.4, §2.5), replaced whole.
async function cardsStatements(env: DocumentEnv, documentId: string): Promise<Telling> {
  const { cards, threads } = await readInboxCards(env, documentId);
  const unit = { documentId, unit: 'cards', bytes: rowsBytes(cards) + rowsBytes(threads) };
  const stmts = [
    askUnit(env, unit),
    env.DB.prepare(
      `DELETE FROM inbox_cards WHERE document_id = ?1 AND ${unitAdmitted('?2', '?3')}`,
    ).bind(documentId, unit.unit, unit.bytes),
    env.DB.prepare(
      `DELETE FROM collab_threads WHERE document_id = ?1 AND tab_id = ?2 AND ${unitAdmitted('?3', '?4')}`,
    ).bind(documentId, CARD_THREADS_TAB, unit.unit, unit.bytes),
  ];
  for (const chunk of jsonChunks(cards)) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO inbox_cards
           (document_id, item_id, item_key, type, title, status, assignee_id, listed, updated_at, board, boards)
         SELECT ?1, value ->> '$.item_id', value ->> '$.item_key', value ->> '$.type', value ->> '$.title',
                value ->> '$.status', value ->> '$.assignee_id', value ->> '$.listed', value ->> '$.updated_at',
                value ->> '$.board', value ->> '$.boards'
           FROM json_each(?2)
          WHERE ${unitAdmitted('?3', '?4')}`,
      ).bind(documentId, chunk, unit.unit, unit.bytes),
    );
  }
  for (const chunk of jsonChunks(threads)) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO collab_threads
           (document_id, tab_id, tab_name, element_id, element_label, resolved, comment_count, participant_ids,
            mentioned_ids, latest_text, latest_author_name, latest_author_color, first_at, latest_at)
         SELECT ?1, ?3, '', value ->> '$.item_id', value ->> '$.title', 0, value ->> '$.comment_count',
                value ->> '$.participant_ids', value ->> '$.mentioned_ids', COALESCE(value ->> '$.latest_text', ''),
                COALESCE(value ->> '$.latest_author_name', ''), COALESCE(value ->> '$.latest_author_color', ''),
                COALESCE(value ->> '$.first_at', 0), COALESCE(value ->> '$.latest_at', 0)
           FROM json_each(?2)
          WHERE ${unitAdmitted('?4', '?5')}`,
      ).bind(documentId, chunk, CARD_THREADS_TAB, unit.unit, unit.bytes),
    );
  }
  return telling(stmts, [unit]);
}

// ---------- A tab unit ------------------------------------------------------------------------------------

type StoredTab = { id: string; name: string; data: string; drawing_of: string | null };

// What every part of a tab unit is built from: the tab as stored (null once it has gone), its body, the texts it holds
// outside its body, a PDF tab's previous files, and its rows in the collaboration index with what they anchor to.
type TabUnitInput = {
  readonly env: DocumentEnv;
  readonly documentId: string;
  readonly tabId: string;
  readonly tab: StoredTab | null;
  readonly body: Record<string, unknown>;
  readonly storedTexts: readonly string[];
  readonly previous: readonly PreviousStoredFile[];
  /** The blobs a live tab's state names besides its row's, from its digest (a PDF's marks' pictures). */
  readonly marked: readonly BlobKey[];
  /** Whether everything its versions name could be read into `marked`. */
  readonly versionsTold: boolean;
  readonly collab: TabCollab;
};

// A tab's collaboration rows: an element tab's from its elements, a live tab's from its state (inbox.md §2.7).
type TabCollab = { readonly rows: CollabIndexRows; readonly anchor: CollabAnchor };

function parseBody(data: string): Record<string, unknown> {
  try {
    const body: unknown = JSON.parse(data);
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// The tab's comment threads and actions (docs/specs/013-workspace/inbox.md §2.1), replaced whole. `tab` null: the
// tab has gone, and its rows with it.
function collabStatements({ env, documentId, tabId, tab, collab }: TabUnitInput): Telling {
  const { rows, anchor } = collab;
  const unit = {
    documentId,
    unit: `collab:${tabId}`,
    bytes: tab ? rowsBytes(rows.actions) + rowsBytes(rows.threads) : 0,
  };
  const stmts = [
    askUnit(env, unit),
    ...['collab_actions', 'collab_threads'].map((table) =>
      env.DB.prepare(
        `DELETE FROM ${table} WHERE document_id = ?1 AND tab_id = ?2 AND ${unitAdmitted('?3', '?4')}`,
      ).bind(documentId, tabId, unit.unit, unit.bytes),
    ),
  ];
  if (!tab) return telling(stmts);
  for (const chunk of jsonChunks(rows.actions)) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO collab_actions
           (document_id, tab_id, tab_name, element_id, action_id, element_label, name, description, status,
            assignee_user_id, assignee_member_id, assignee_name, assigner_id, assigner_name, team_id,
            created_at, updated_at, anchor)
         SELECT ?1, ?2, ?3, value ->> '$.elementId', value ->> '$.actionId', value ->> '$.elementLabel',
                value ->> '$.name', value ->> '$.description', value ->> '$.status',
                value ->> '$.assigneeUserId', value ->> '$.assigneeMemberId', value ->> '$.assigneeName',
                value ->> '$.assignerId', value ->> '$.assignerName', value ->> '$.teamId',
                value ->> '$.createdAt', value ->> '$.updatedAt', ?5
           FROM json_each(?4)
          WHERE ${unitAdmitted('?6', '?7')}`,
      ).bind(documentId, tabId, tab.name, chunk, anchor, unit.unit, unit.bytes),
    );
  }
  for (const chunk of jsonChunks(rows.threads)) {
    stmts.push(
      env.DB.prepare(
        `INSERT INTO collab_threads
           (document_id, tab_id, tab_name, element_id, element_label, resolved, comment_count,
            participant_ids, mentioned_ids, latest_text, latest_author_name, latest_author_color,
            first_at, latest_at, anchor)
         SELECT ?1, ?2, ?3, value ->> '$.elementId', value ->> '$.elementLabel',
                CASE WHEN value ->> '$.resolved' THEN 1 ELSE 0 END, value ->> '$.commentCount',
                value -> '$.participantIds', value -> '$.mentionedIds', value ->> '$.latestText',
                value ->> '$.latestAuthorName', value ->> '$.latestAuthorColor',
                value ->> '$.firstAt', value ->> '$.latestAt', ?5
           FROM json_each(?4)
          WHERE ${unitAdmitted('?6', '?7')}`,
      ).bind(documentId, tabId, tab.name, chunk, anchor, unit.unit, unit.bytes),
    );
  }
  return telling(stmts, [unit]);
}

// What the Inbox shows of the tab's form (docs/specs/030-forms/forms.md "Hearing about responses"): its name, its
// heading and the board its responses land on, on the tab's form links.
function formLinkStatements({ env, documentId, tabId, tab, body }: TabUnitInput): Telling {
  if (!tab) return telling([]);
  const shown = formLinkShown(tab.name, body);
  return telling([
    env.DB.prepare(
      `UPDATE form_links SET tab_name = ?3, heading = ?4, board_tab_id = ?5
        WHERE document_id = ?1 AND tab_id = ?2
          AND (tab_name IS NOT ?3 OR heading IS NOT ?4 OR board_tab_id IS NOT ?5)`,
    ).bind(documentId, tabId, shown.tabName, shown.heading, shown.boardTabId),
  ]);
}

// A tab that has gone takes its tab-scoped share links with it (docs/specs/013-workspace/tab-scoped-share-links.md),
// as the tab's own delete route does; this keeps any other way a tab goes from leaving one behind.
function goneTabStatements({ env, documentId, tabId, tab }: TabUnitInput): Telling {
  if (tab) return telling([]);
  return telling([
    env.DB.prepare('DELETE FROM shared_with WHERE document_id = ?1 AND tab_id = ?2').bind(
      documentId,
      tabId,
    ),
    env.DB.prepare('DELETE FROM share_links WHERE document_id = ?1 AND tab_id = ?2').bind(
      documentId,
      tabId,
    ),
  ]);
}

// The keys the tab holds in the blob store (docs/specs/006-document/blob-store.md "Holds and retention"), replaced
// whole: what the retention sweep reads. A tab of a kind that never holds a blob writes nothing; a tab that has gone
// lets go of what it held.
function blobHoldStatements({
  env,
  documentId,
  tabId,
  tab,
  body,
  previous,
  marked,
  versionsTold: told,
}: TabUnitInput): Telling {
  const holds = tab ? tabBlobHolds(body, previous, marked) : [];
  if (holds === null) return telling([]);
  // Only what the tab let go of is deleted: the row's end is when it was last held (blob-retention.ts).
  const stmts = [
    told
      ? env.DB.prepare(
          `DELETE FROM document_blobs WHERE document_id = ?1 AND tab_id = ?2
             AND key NOT IN (SELECT value ->> '$.key' FROM json_each(?3))`,
        ).bind(documentId, tabId, JSON.stringify(holds))
      : untoldStatement(env, documentId, Date.now()),
  ];
  if (holds.length > 0)
    stmts.push(
      env.DB.prepare(
        `INSERT INTO document_blobs (document_id, tab_id, key, until)
         SELECT ?1, ?2, value ->> '$.key', value ->> '$.until' FROM json_each(?3)
          WHERE ${EXISTS_DOCUMENT}
         ON CONFLICT (document_id, tab_id, key) DO UPDATE SET until = excluded.until
          WHERE until IS NOT excluded.until`,
      ).bind(documentId, tabId, JSON.stringify(holds)),
    );
  // Never refused: a file nothing holds is swept.
  stmts.push(tellUnit(env, { documentId, unit: `blobs:${tabId}`, bytes: rowsBytes(holds) }));
  return telling(stmts);
}

// The tab's content search row (docs/specs/013-workspace/content-search.md): its text with the texts it holds outside
// its body (the inputs of the sheets it references, a text document's writing and drawings), or a delete when it has
// gone or holds no text. A drawing tab has none: its words are its text document's ("What is searched").
function searchStatements({
  env,
  documentId,
  tabId,
  tab,
  body,
  storedTexts,
}: Pick<TabUnitInput, 'env' | 'documentId' | 'tabId' | 'tab' | 'body' | 'storedTexts'>): Telling {
  if (!tab || tab.drawing_of) return contentSearchStatements(env, documentId, tabId, '', null);
  const text = tabSearchText({ ...body, name: tab.name }, storedTexts);
  return contentSearchStatements(env, documentId, tabId, tab.name, text);
}

// Every part of a tab unit, in batch order.
const TAB_UNIT_PARTS = [
  collabStatements,
  formLinkStatements,
  goneTabStatements,
  blobHoldStatements,
  searchStatements,
] as const;

// A tab's sheets, as the search text reads them: those its elements reference (sheet_refs) and, in a spreadsheet,
// whose sheet tab is its sheet, the sheet made on it (docs/specs/029-sheets/spreadsheet.md "The workbook shape").
async function tabSheetInputs(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
): Promise<string[]> {
  const refs = await env.DOCUMENT_DB.prepare(
    `SELECT sheet_id FROM sheet_refs WHERE tab_id = ?1
     UNION SELECT id FROM sheets
      WHERE document_id = ?2 AND tab_id = ?1 AND EXISTS (SELECT 1 FROM workbook WHERE document_id = ?2)`,
  )
    .bind(tabId, documentId)
    .all<{ sheet_id: string }>();
  const ids = (refs.results ?? []).map((r) => r.sheet_id);
  if (ids.length === 0) return [];
  return readSheetSearchInputs(env, documentId, ids);
}

async function readStoredTab(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
): Promise<StoredTab | null> {
  return env.DOCUMENT_DB.prepare(
    `SELECT t.id, t.name, t.data, t.drawing_of FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id
      WHERE dt.document_id = ? AND t.id = ?`,
  )
    .bind(documentId, tabId)
    .first<StoredTab>();
}

// A drawing tab's text document's row, built afresh as its own unit builds it: a drawing's words are its.
async function textDocumentSearchStatements(
  env: DocumentEnv,
  documentId: string,
  textTabId: string,
): Promise<Telling> {
  const tab = await readStoredTab(env, documentId, textTabId);
  if (!tab || tab.drawing_of) return telling([]);
  const body = parseBody(tab.data);
  const { texts } = await storedTextsOf(env, documentId, textTabId, body);
  return searchStatements({ env, documentId, tabId: textTabId, tab, body, storedTexts: texts });
}

// Each drawing tab's words of a text document tab, in the document's order, its name left out.
async function drawingSearchTexts(
  env: DocumentEnv,
  documentId: string,
  textTabId: string,
): Promise<string[]> {
  const rows = await env.DOCUMENT_DB.prepare(
    `SELECT t.data FROM tabs t JOIN document_tabs dt ON dt.tab_id = t.id AND dt.document_id = ?
      WHERE t.drawing_of = ? ORDER BY dt.order_index`,
  )
    .bind(documentId, textTabId)
    .all<{ data: string }>();
  return (rows.results ?? []).flatMap((r) => {
    const text = tabSearchText({ ...parseBody(r.data), name: '' }, []).trim();
    return text ? [text] : [];
  });
}

// The blobs a PDF tab's versions name, which a restore brings back; the module loaded only for a PDF tab.
async function pdfVersionHolds(
  env: DocumentEnv,
  tabId: string,
): Promise<{ keys: readonly BlobKey[]; told: boolean }> {
  const { PDF_VERSION_HOLDS } = await import('../pdf-documents/pdf-version-holds');
  const told = await versionsTold(env, PDF_VERSION_HOLDS, tabId);
  const keys = await versionHolds(env, PDF_VERSION_HOLDS.tables, tabId);
  return { keys: keys.filter(isBlobKey), told };
}

async function tabStatements(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
): Promise<Telling> {
  const tab = await readStoredTab(env, documentId, tabId);
  // One body at a time: a drain after a 200-tab import holds one tab in memory, never the document.
  const body = tab ? parseBody(tab.data) : {};
  const { texts, digest } = tab
    ? await storedTextsOf(env, documentId, tabId, body)
    : { texts: [], digest: null };
  // A PDF tab's previous versions, whose bytes it holds until their day.
  const previous = tab && body.kind === 'pdf' ? await previousStoredFiles(env, tabId) : [];
  const collab = await tabCollab(env, documentId, tabId, body, digest);
  const versions =
    tab && body.kind === 'pdf' ? await pdfVersionHolds(env, tabId) : { keys: [], told: true };
  const input = {
    env,
    documentId,
    tabId,
    tab,
    body,
    storedTexts: texts,
    previous,
    marked: [...(digest?.blobKeys ?? []), ...versions.keys],
    versionsTold: versions.told,
    collab,
  };
  const unit = TAB_UNIT_PARTS.map((part) => part(input));
  if (!tab?.drawing_of) return allTold(unit);
  return allTold([...unit, await textDocumentSearchStatements(env, documentId, tab.drawing_of)]);
}

// What a tab holds outside its body, as text: a live tab's (a text document's writing), read through its digest
// (docs/specs/006-document/kinds-outside-the-canvas.md "Live state"), which comes back with it, or the inputs of its
// sheets.
// The PDF tab's search text from its stored file's reading and its live changes, loaded only for a PDF tab.
async function pdfSearchTextOf(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  file: { readonly blob: BlobKey; readonly size: number },
): Promise<string> {
  const [{ pdfTabSearchText }, { PDF_LIVE_TAB }, { PdfLiveChanges }] = await Promise.all([
    import('../pdf-documents/pdf-search-text'),
    import('../pdf-documents/pdf-live-tab'),
    import('@livedoc/pdf-documents'),
  ]);
  const { state } = await readLiveTabStateAt(env, PDF_LIVE_TAB, tabId);
  return pdfTabSearchText(env, documentId, tabId, file, PdfLiveChanges.load([state]));
}

async function storedTextsOf(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  body: Record<string, unknown>,
): Promise<{ texts: string[]; digest: LiveTabDigest | null }> {
  const live = liveTabKindOfTab(body);
  if (!live) return { texts: await tabSheetInputs(env, documentId, tabId), digest: null };
  const digest = await refreshLiveTabDigest(env, live, documentId, tabId);
  // A PDF's pages, their marks and comments (pdf-search-text.ts), past the words under its marks the digest holds.
  const file = live.tabKind === 'pdf' ? pdfTabOf(body) : null;
  const own = file ? await pdfSearchTextOf(env, documentId, tabId, file) : digest.searchText;
  return {
    texts: [own, ...(await drawingSearchTexts(env, documentId, tabId))],
    digest,
  };
}

// The tab's rows in the collaboration index (docs/specs/013-workspace/inbox.md §2.1, §2.7): an element tab's from its
// elements; a live tab's from its digest, its authors' keys turned into identities and its actions given the
// document's team.
async function tabCollab(
  env: DocumentEnv,
  documentId: string,
  tabId: string,
  body: Record<string, unknown>,
  digest: LiveTabDigest | null,
): Promise<TabCollab> {
  if (!digest) {
    // A spreadsheet's sheet tab holds no elements: its rows are its sheets' comment threads (029-sheets/review.md).
    const sheetRows = await sheetThreadCollab(env, documentId, tabId, () =>
      documentTeam(env, documentId),
    );
    if (sheetRows) return { rows: sheetRows, anchor: 'cell' };
    const elements = Array.isArray(body.elements) ? (body.elements as Element[]) : [];
    return { rows: collabIndexRowsFromElements(elements), anchor: 'element' };
  }
  // Where the kind's threads anchor and the line naming them: a text document's writing, a PDF's marks (§2.7).
  // A live kind with no comments gives no rows.
  const threads = liveTabKindOfTab(body)?.threads;
  if (!threads) return { rows: { actions: [], threads: [] }, anchor: 'element' };
  const { anchor, log } = threads;
  const rows = digest.collab ?? { actions: [], threads: [] };
  if (rows.threads.length === 0) return { rows, anchor };
  const keys = rowKeys(rows);
  const owners = await keyOwners(env, documentId, keys);
  const teamId = rows.actions.length > 0 ? await documentTeam(env, documentId) : null;
  console.info(
    `[outbox] ${log} document=${documentId} tab=${tabId} threads=${rows.threads.length} actions=${rows.actions.length} keys=${keys.size} resolved=${owners.size}`,
  );
  // A key none of the document's people make: its author is left out of the row; said, so the gap shows (§2.7).
  const unmatched = [...keys].filter((key) => !owners.has(key));
  if (unmatched.length > 0)
    console.warn(
      `[outbox] ${log}-unmatched document=${documentId} tab=${tabId} count=${unmatched.length} keys=${unmatched.join(',')}`,
    );
  return { rows: resolveCollabKeys(rows, owners, teamId), anchor };
}

async function documentTeam(env: DocumentEnv, documentId: string): Promise<string | null> {
  const row = await env.DB.prepare('SELECT team_id FROM documents WHERE id = ?')
    .bind(documentId)
    .first<{ team_id: string | null }>();
  return row?.team_id ?? null;
}

// The cards' content search row, under ITEMS_SEARCH_KEY; no cards deletes it.
async function itemsSearchStatements(env: DocumentEnv, documentId: string): Promise<Telling> {
  const text = itemsSearchText(await listItems(env, documentId));
  return contentSearchStatements(env, documentId, ITEMS_SEARCH_KEY, '', text);
}

// ---------- The drain -------------------------------------------------------------------------------------

type Unit = {
  name: string;
  kind: 'document' | 'tab';
  rows: OutboxRow[];
  build: () => Promise<Telling>;
};

function unitsOf(
  env: DocumentEnv,
  documentId: string,
  rows: OutboxRow[],
  now: number,
  databaseBytes: number,
): Unit[] {
  const documentRows = rows.filter((r) => r.kind !== 'tab');
  const units: Unit[] = [];
  if (documentRows.length > 0) {
    const kinds = new Set(documentRows.map((r) => r.kind));
    units.push({
      name: 'summary',
      kind: 'document',
      rows: documentRows,
      build: async () =>
        allTold([
          telling(
            kinds.has('summary') ? await summaryStatements(env, documentId, databaseBytes) : [],
          ),
          telling(kinds.has('images') ? await imagesStatements(env, documentId, now) : []),
          ...(kinds.has('cards') ? [await cardsStatements(env, documentId)] : []),
          ...(kinds.has('items') ? [await itemsSearchStatements(env, documentId)] : []),
        ]),
    });
  }
  for (const row of rows.filter((r) => r.kind === 'tab')) {
    units.push({
      name: `tab:${row.key}`,
      kind: 'tab',
      rows: [row],
      build: () => tabStatements(env, documentId, row.key),
    });
  }
  return units;
}

// Run `tasks` at most `limit` at a time.
export async function pooled<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = new Array<T>(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]!();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

// One drain: at most DRAIN_TABS tab units and the document unit, PUSH_CONCURRENCY batches at once. Never throws for a
// unit: a failed unit keeps its keys (logged) and is counted in `failed`, so the room retries later.
export async function drainOutbox(
  env: DocumentEnv,
  documentId: string,
  // What the room's database holds, where the runtime says it.
  databaseBytes?: number,
): Promise<DrainResult> {
  const db = env.DOCUMENT_DB;
  const last = await db.prepare('SELECT MAX(id) AS id FROM outbox').first<{ id: number | null }>();
  const upTo = last?.id ?? null;
  if (upTo === null) return { keys: 0, units: 0, failed: 0, more: false };
  // Marked as read before it is read: a key written from here on is queued anew (outbox-trigger.ts), under an id past
  // the mark, so it is neither read now nor deleted below.
  await db
    .prepare(
      `INSERT INTO outbox_taken (one, up_to) VALUES (1, ?)
       ON CONFLICT (one) DO UPDATE SET up_to = excluded.up_to`,
    )
    .bind(upTo)
    .run();
  const all = (
    await db
      .prepare('SELECT id, kind, key FROM outbox WHERE document_id = ? AND id <= ? ORDER BY id')
      .bind(documentId, upTo)
      .all<OutboxRow>()
  ).results;
  if (all.length === 0) return { keys: 0, units: 0, failed: 0, more: false };
  const tabs = all.filter((r) => r.kind === 'tab');
  const taken = new Set(tabs.slice(0, DRAIN_TABS).map((r) => r.id));
  const rows = all.filter((r) => r.kind !== 'tab' || taken.has(r.id));
  const more = rows.length < all.length;
  const now = Date.now();
  const push = (unit: Unit) => async () => {
    try {
      const told = await unit.build();
      let refused = await tell(env, told);
      if (refused.length > 0 && (await clearOldestSearchTexts(env, documentId, refused)))
        refused = await tell(env, told);
      if (refused.length > 0)
        console.warn(
          `[kept-bytes] unit_refused id=${documentId} units=${refused.map((r) => r.unit).join(',')}`,
        );
      return { unit, ok: true };
    } catch (error) {
      console.warn(`[outbox] unit failed id=${documentId} unit=${unit.name}`, error);
      return { unit, ok: false };
    }
  };
  // The tabs' units first: a tab's unit refreshes what the document's reads (a live tab's digest and the image
  // references it holds), so the document's unit, built after them, carries them in this drain (D8).
  const units = unitsOf(env, documentId, rows, now, databaseBytes ?? 0);
  const outcomes = [
    ...(await pooled(units.filter((u) => u.kind === 'tab').map(push), PUSH_CONCURRENCY)),
    ...(await pooled(units.filter((u) => u.kind === 'document').map(push), PUSH_CONCURRENCY)),
  ];
  const pushed = outcomes.filter((o) => o.ok).flatMap((o) => o.unit.rows.map((r) => r.id));
  if (pushed.length > 0) {
    await env.DOCUMENT_DB.prepare('DELETE FROM outbox WHERE id IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(pushed))
      .run();
  }
  const result = {
    keys: pushed.length,
    units: outcomes.filter((o) => o.ok).length,
    failed: outcomes.filter((o) => !o.ok).length,
    more,
  };
  console.info(
    `[outbox] drained id=${documentId} units=${result.units} keys=${result.keys} more=${result.more}`,
  );
  return result;
}
