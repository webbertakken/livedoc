// The worker's way into a document's room (docs/specs/006-document/document-storage.md "Interfaces and
// contracts"): the one place that stubs DOCUMENT_ROOM. One client per document: the room's RPCs with the document id
// filled in, and a `fetch` that names the document on every call (X-Document-Id), so a room knows whose legacy state
// to take over (docs/specs/006-document/document-storage-move.md). Every read or
// write of one document's content from outside its routes comes through here.
//
// Inside the room itself the same call is a plain method call (DocumentRoom's local namespace), so code the worker
// and the room share (a document read's outline) costs no hop there.

import type { PdfAsker } from '../pdf-reader/reader-time';
import type { ArticleWritingDigest } from '@livedoc/text-documents';
import type { PagesRoomRun, PagesRunLanding } from '../pages-migration/pages-migration-run';
import type { PagesRoomRestore } from '../pages-migration/pages-migration-restore';
import type { AccessLevel } from '@livedoc/api-schema';
import type { CopiedReviewChoice } from '@livedoc/text-documents';
import type { ImportAnswer } from '@livedoc/sheets';
import type { RangeReadQuery } from '../routes/sheet-range-read';
import type { Item } from '@livedoc/items';
import type { ReportFileOutcome, RoomReport } from '../reports/report-kinds';
import type { SheetRowOutcome } from '../forms/sheet-response';
import type { SpreadsheetFormAsk, SpreadsheetFormRow } from '../forms/spreadsheet-response';
import type { ContentSummary } from '../db/content-summary';
import type { PagesRoomPlan } from '../pages-migration/pages-migration-count';
import type { Env } from '../types';
import type { MoveOutcome } from './content-move';
import type { ImageReader } from '../db/image-holds';
import type { DocumentCopy, DocumentOutline } from './document-content';
import type { CreateOutcome, DocumentSeed } from './document-create';
import { roomUnavailable, type RouteIdentity } from './document-route';
import { isWriteMethod } from '../request-method';
import { askOnceMore, roomFailureMarks } from '../safe-read-retry';
import type { DocumentRoomRpc } from './document-rpc';
import { nameDoor, type RoomDoor } from './room-door';
import type { PdfInsertRead } from '../pdf-documents/pdf-insert-read';
import type { SheetRoomDry } from '../sheets-migration/sheet-migration-dry';
import type { SheetRoomRestore } from '../sheets-migration/sheet-migration-restore';
import type { SheetRoomRun, SplitSpreadsheet } from '../sheets-migration/sheet-migration-run';
import type { ShareAnswer, ShareMessage, SharedTabCopy } from './tab-shares';
import { Payer, PAYER_HEADER } from '../written-rows/payer';
import { currentTally, reserveRows } from '../written-rows/tally';
import { weighValue } from '../written-rows/weigh';

/** Names the document on every worker-to-room fetch. */
export const DOCUMENT_ID_HEADER = 'X-Document-Id';

export type DocumentRoomClient = {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
  route(request: Request, identity: RouteIdentity): Promise<Response>;
  create(seed: DocumentSeed): Promise<CreateOutcome>;
  outline(): Promise<DocumentOutline>;
  hasTab(tabId: string): Promise<boolean>;
  readableImages(imageIds: readonly string[], reader: ImageReader): Promise<string[]>;
  // Whether D1 has everything the document holds; when not, the room tells it now (holds/untold-holds.ts).
  tellHolds(): Promise<boolean>;
  image(request: Request, identity: RouteIdentity): Promise<Response>;
  // `copierLevel`: a Viewer takes a text document as a Viewer's copy (review.md "What a Viewer receives"), and nobody
  // below Editor takes a hidden layer (layers.md "Who takes a hidden layer").
  exportCopy(
    onlyTabId: string | null,
    redactAuthorsFor: string | null,
    copierLevel?: AccessLevel,
    // What a text document's copy keeps of its review (files-and-print.md "Make a copy"); null: all of it.
    review?: CopiedReviewChoice | null,
  ): Promise<DocumentCopy | null>;
  importCopy(copy: DocumentCopy): Promise<ContentSummary>;
  item(itemId: string): Promise<Item | null>;
  respondToForm(request: Request, identity: RouteIdentity): Promise<Response>;
  // A range of this spreadsheet for another's IMPORTRANGE, read as `identity` (routes/sheet-range-read.ts).
  readRange(query: RangeReadQuery, identity: RouteIdentity): Promise<ImportAnswer>;
  // This PDF document baked for another's changeset to insert (pdf-documents/pdf-insert-read.ts).
  pdfInsertFile(asker: PdfAsker): Promise<PdfInsertRead>;
  // A form's sheet in this spreadsheet (forms/spreadsheet-response.ts): whether it holds, and a row written.
  formSheetThere(ask: SpreadsheetFormAsk): Promise<boolean>;
  writeFormResponse(row: SpreadsheetFormRow): Promise<SheetRowOutcome>;
  fileReport(tabId: string, report: RoomReport): Promise<ReportFileOutcome>;
  // A tab shared between documents (tab-shares.ts): the tab and its holders for one joining through this document,
  // the join recorded here, and what another holder (`from`) sends.
  sharedTabCopy(tabId: string): Promise<SharedTabCopy | null>;
  shareJoined(tabId: string, member: string, seenUpdatedAt: number): Promise<boolean>;
  receiveShares(from: string, messages: ShareMessage[]): Promise<ShareAnswer[]>;
  partShares(): Promise<void>;
  // The sweep's move of the document's content into the room (content-move.ts); null when D1 has no row for it.
  move(): Promise<MoveOutcome | null>;
  // The Sheets migration's dry run (sheet-migration-dry.ts): what the document would become, as counts.
  sheetMigrationDry(documentName: string): Promise<SheetRoomDry>;
  // The Sheets migration's run (sheet-migration-run.ts): the document migrated in one checked transaction; a split's
  // second ask names the spreadsheet made from its first answer's seed.
  sheetMigrationRun(documentName: string, spreadsheet?: SplitSpreadsheet): Promise<SheetRoomRun>;
  // The Sheets migration's way back (sheet-migration-restore.ts): the document put back from its run's copy.
  sheetMigrationRestore(): Promise<SheetRoomRestore>;
  // A split's spreadsheet's read back of the sheets it was made with: each one's cells digest; reads only.
  sheetCellsDigests(sheetIds: readonly string[]): Promise<Record<string, string>>;
  // The room's content summary as it would push it now (summary-refresh-sweep.ts); reads only.
  contentSummary(): Promise<ContentSummary>;
  // The summary counted anew from the content and its history (empty-document-sweep.ts); reads only.
  recountContent(): Promise<ContentSummary>;
  // What the Pages migration would do (pages-migration-sweep.ts), as counts; reads only.
  pagesMigrationDry(): Promise<PagesRoomPlan>;
  // The Pages migration's run (pages-migration-run.ts): the seed first, then the landing with the text documents made.
  pagesMigrationRun(documentName: string, landing?: PagesRunLanding): Promise<PagesRoomRun>;
  // The Pages migration's way back (pages-migration-restore.ts).
  pagesMigrationRestore(): Promise<PagesRoomRestore>;
  // A text document's writing as stored, for the Pages migration's read back.
  textDocumentWriting(tabId: string): Promise<ArticleWritingDigest>;
};

type RoomStub = DocumentRoomRpc & {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
  move(documentId: string): Promise<MoveOutcome | null>;
  pagesMigrationDry(documentId: string): Promise<PagesRoomPlan>;
  pagesMigrationRun(
    documentId: string,
    documentName: string,
    landing?: PagesRunLanding,
  ): Promise<PagesRoomRun>;
  pagesMigrationRestore(documentId: string): Promise<PagesRoomRestore>;
  textDocumentWriting(documentId: string, tabId: string): Promise<ArticleWritingDigest>;
  sheetMigrationDry(documentId: string, documentName: string): Promise<SheetRoomDry>;
  sheetMigrationRun(
    documentId: string,
    documentName: string,
    spreadsheet?: SplitSpreadsheet,
  ): Promise<SheetRoomRun>;
  sheetMigrationRestore(documentId: string): Promise<SheetRoomRestore>;
  sheetCellsDigests(
    documentId: string,
    sheetIds: readonly string[],
  ): Promise<Record<string, string>>;
};

// The stub with every RPC sent as `paidBy`, so none is charged to nobody.
function paidRoom(stub: RoomStub, payer: string): RoomStub {
  // Called on the stub itself, never taken off it: any name read from a stub is a call to the room.
  const room = stub as RoomStub & { paidBy: PaidBy };
  return new Proxy(stub, {
    get: (_target, key) => {
      if (typeof key !== 'string') return undefined;
      if (key === 'fetch')
        return (input: Request | string, init?: RequestInit) => room.fetch(input, init);
      return (...args: unknown[]) => room.paidBy(payer, key, ...args);
    },
  });
}
type PaidBy = (payer: string, method: string, ...args: unknown[]) => Promise<unknown>;

export function documentRoom(
  env: Pick<Env, 'DOCUMENT_ROOM'>,
  documentId: string,
): DocumentRoomClient {
  const ns = env.DOCUMENT_ROOM;
  // The stub's RPC types wrap every answer for the wire; the shapes here are the class's own.
  const stub = ns.get(ns.idFromName(documentId)) as unknown as RoomStub;
  // Who is being worked for pays for what the room writes too (docs/specs/016-platform/written-rows.md "Counting").
  const payer = currentTally()?.payer;
  const room = payer ? paidRoom(stub, Payer.write(payer)) : stub;
  const name = (headers: Headers) => {
    headers.set(DOCUMENT_ID_HEADER, documentId);
    if (payer) headers.set(PAYER_HEADER, Payer.write(payer));
    else headers.delete(PAYER_HEADER);
    nameDoor(headers, null);
  };
  // As the worker's own fetch has it, a redirect is the visitor's to follow.
  const at = (door: RoomDoor) => async (request: Request, identity: RouteIdentity) => {
    const asking = new Request(await withWholeBody(request), { redirect: 'manual' });
    name(asking.headers);
    nameDoor(asking.headers, { door, identity });
    return room.fetch(asking);
  };
  return {
    fetch: (input, init) => {
      if (typeof input !== 'string') {
        const request = new Request(input, init);
        name(request.headers);
        return withWholeBody(request).then((whole) => room.fetch(whole));
      }
      const headers = new Headers(init?.headers);
      name(headers);
      return room.fetch(input, { ...init, headers });
    },
    route: at('route'),
    create: (seed) => room.create(documentId, seed),
    outline: () => room.outline(documentId),
    hasTab: (tabId) => room.hasTab(documentId, tabId),
    readableImages: (imageIds, reader) => room.readableImages(documentId, imageIds, reader),
    tellHolds: () => room.tellHolds(documentId),
    image: at('image'),
    exportCopy: (onlyTabId, redact, copierLevel, review) =>
      room.exportCopy(documentId, onlyTabId, redact, copierLevel, review),
    importCopy: async (copy) => {
      // A copy is asked for in a few bytes and written in full.
      await reserveRows(weighValue(copy));
      return room.importCopy(documentId, copy);
    },
    item: (itemId) => room.item(documentId, itemId),
    respondToForm: at('respondToForm'),
    readRange: (query, identity) => room.readRange(documentId, query, identity),
    pdfInsertFile: (asker) => room.pdfInsertFile(documentId, asker),
    formSheetThere: (ask) => room.formSheetThere(documentId, ask),
    writeFormResponse: (row) => room.writeFormResponse(documentId, row),
    fileReport: (tabId, report) => room.fileReport(documentId, tabId, report),
    sharedTabCopy: (tabId) => room.sharedTabCopy(documentId, tabId),
    shareJoined: (tabId, member, seen) => room.shareJoined(documentId, tabId, member, seen),
    receiveShares: (from, messages) => room.receiveShares(documentId, from, messages),
    partShares: () => room.partShares(documentId),
    move: () => room.move(documentId),
    sheetMigrationDry: (documentName) => room.sheetMigrationDry(documentId, documentName),
    sheetMigrationRun: (documentName, spreadsheet) =>
      room.sheetMigrationRun(documentId, documentName, spreadsheet),
    sheetMigrationRestore: () => room.sheetMigrationRestore(documentId),
    sheetCellsDigests: (sheetIds) => room.sheetCellsDigests(documentId, sheetIds),
    contentSummary: () => room.contentSummary(documentId),
    recountContent: () => room.recountContent(documentId),
    pagesMigrationDry: () => room.pagesMigrationDry(documentId),
    pagesMigrationRun: (documentName, landing) =>
      room.pagesMigrationRun(documentId, documentName, landing),
    pagesMigrationRestore: () => room.pagesMigrationRestore(documentId),
    textDocumentWriting: (tabId) => room.textDocumentWriting(documentId, tabId),
  };
}

// A body is taken in here, whole: it may be sent a byte at a time, and a room that waits for it stays awake and is
// charged for, where the worker waits for nothing (docs/specs/016-platform/written-rows.md "Time awake"). Its length is
// held to its cap before any route runs (request-body.ts).
async function withWholeBody(request: Request): Promise<Request> {
  return request.body ? new Request(request, { body: await request.arrayBuffer() }) : request;
}

// A worker request answered by a room: the room's answer, or 503 `room_unavailable` when the call throws (D16). A
// GET or HEAD whose failure the Durable Object marks retryable asks once more first (api.md "A read asks once more");
// `call` makes a fresh stub each time, as a failed one may stay broken.
export async function askRoom(
  request: Request,
  call: () => Promise<Response>,
  wait?: () => Promise<void>,
): Promise<Response> {
  try {
    return isWriteMethod(request.method)
      ? await call()
      : await askOnceMore('room', call, roomFailureMarks, wait);
  } catch (error) {
    return roomUnavailable(request, error);
  }
}
