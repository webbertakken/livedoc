// The room's RPC surface (docs/specs/006-document/document-storage.md): what
// the worker asks of a document's room, as plain functions over the room's env. DocumentRoom binds each call to its
// one document and runs it here; the tests' rooms (test-sqlite-d1.ts) run the same functions over shared tables.
// The worker calls these only through document-client.ts.

import type { PdfAsker } from '../pdf-reader/reader-time';
import type { AccessLevel } from '@livedoc/api-schema';
import type { CopiedReviewChoice } from '@livedoc/text-documents';
import type { ImportAnswer } from '@livedoc/sheets';
import { answerRangeRead, type RangeReadQuery } from '../routes/sheet-range-read';
import { nestedFrom } from '../routes/sheet-range-import';
import type { Item } from '@livedoc/items';
import type { ContentSummary } from '../db/content-summary';
import { recountContent } from './content-recount';
import { contentSummaryOf } from './content-summary';
import { readItem } from '../db';
import { readableImages, type ImageReader } from '../db/image-holds';
import { holdsTold } from '../holds/room-holds';
import { answerFormRequest } from '../routes/forms';
import type { SheetRowOutcome } from '../forms/sheet-response';
import {
  spreadsheetFormSheetThere,
  writeSpreadsheetFormRow,
  type SpreadsheetFormAsk,
  type SpreadsheetFormRow,
} from '../forms/spreadsheet-response';
import type { ReportFileOutcome, RoomReport } from '../reports/report-kinds';
import { fileReportInRoom } from '../reports/room-file';
import { readPdfForInsert, type PdfInsertRead } from '../pdf-documents/pdf-insert-read';
import type { DocumentEnv } from '../types';
import { answerDocumentImage } from './document-image-request';
import {
  documentHasTab,
  exportDocumentCopy,
  importDocumentCopy,
  readDocumentOutline,
  type DocumentCopy,
  type DocumentOutline,
} from './document-content';
import { createDocumentContent, type CreateOutcome, type DocumentSeed } from './document-create';
import { answerDocumentRequest, documentRouteContext, type RouteIdentity } from './document-route';
import {
  receiveShares,
  recordShareJoin,
  sharedTabCopy,
  type ShareAnswer,
  type ShareMessage,
  type SharedTabCopy,
} from './tab-shares';
import { partFromOtherOwners } from './tab-share-owners';

export type DocumentRoomRpc = {
  // One API request under /api/documents/:id/, answered by the same handlers (document-route.ts).
  route(documentId: string, request: Request, identity: RouteIdentity): Promise<Response>;
  // A create's content: the document row, tabs, items, sheets and deck; answers the first content summary.
  create(documentId: string, seed: DocumentSeed): Promise<CreateOutcome>;
  // The tabs (no bodies), deck and catalogue a document read carries.
  outline(documentId: string): Promise<DocumentOutline>;
  // Whether the document holds the tab (a tab-scoped link's mint and check, a workbench ticket).
  hasTab(documentId: string, tabId: string): Promise<boolean>;
  // Of the images asked for, those the reader sees in the document: the byte endpoint's place check.
  readableImages(
    documentId: string,
    imageIds: readonly string[],
    reader: ImageReader,
  ): Promise<string[]>;
  // Whether D1 has everything the document holds; when not, what it owes is queued (holds/room-holds.ts).
  tellHolds(documentId: string): Promise<boolean>;
  // A drawn snapshot, share card or live image of the document (document-image-request.ts).
  image(documentId: string, request: Request, identity: RouteIdentity): Promise<Response>;
  // A copy's two halves (document-content.ts).
  exportCopy(
    documentId: string,
    onlyTabId: string | null,
    redactAuthorsFor: string | null,
    copierLevel?: AccessLevel,
    review?: CopiedReviewChoice | null,
  ): Promise<DocumentCopy | null>;
  importCopy(documentId: string, copy: DocumentCopy): Promise<ContentSummary>;
  // One card of the document, or null (a team mention's check of a card comment).
  item(documentId: string, itemId: string): Promise<Item | null>;
  // A public form's doors, /api/forms/:code... (read, respond, report), for a form this document holds.
  respondToForm(documentId: string, request: Request, identity: RouteIdentity): Promise<Response>;
  // A range of this spreadsheet for another's IMPORTRANGE (docs/specs/029-sheets/formulas.md "Other workbooks"), read
  // with the reader's own access; never reachable as an API path.
  readRange(
    documentId: string,
    query: RangeReadQuery,
    identity: RouteIdentity,
  ): Promise<ImportAnswer>;
  // This PDF document baked for another's changeset to insert (docs/specs/035-pdf-documents/agents.md "pages
  // insert-from"), whose owner the asker checked; never reachable as an API path.
  pdfInsertFile(documentId: string, asker: PdfAsker): Promise<PdfInsertRead>;
  // A form's sheet in this spreadsheet (docs/specs/029-sheets/plan-links.md "Form responses"): whether its rows may
  // land, and one written, through the form's connection; never reachable as an API path.
  formSheetThere(documentId: string, ask: SpreadsheetFormAsk): Promise<boolean>;
  writeFormResponse(documentId: string, row: SpreadsheetFormRow): Promise<SheetRowOutcome>;
  // A report filed on the board this document holds: a bug report on the Bug Tracker
  // (docs/specs/016-platform/bug-reports.md), an abuse report on Abuse Reports (docs/specs/016-platform/abuse-reports.md).
  fileReport(documentId: string, tabId: string, report: RoomReport): Promise<ReportFileOutcome>;
  // A tab shared between documents (tab-shares.ts): a joining document's copy, the join recorded, and what
  // another holder (`from`) sends.
  sharedTabCopy(documentId: string, tabId: string): Promise<SharedTabCopy | null>;
  shareJoined(
    documentId: string,
    tabId: string,
    member: string,
    seenUpdatedAt: number,
  ): Promise<boolean>;
  receiveShares(documentId: string, from: string, messages: ShareMessage[]): Promise<ShareAnswer[]>;
  // The document changed owner: it parts from the documents that did not come with it (tab-share-owners.ts).
  partShares(documentId: string): Promise<void>;
  // The content summary as the room would push it now (document-storage.md "Refreshing the summaries"): reads only.
  contentSummary(documentId: string): Promise<ContentSummary>;
  // The empty clean-up's question before it moves the document (content-recount.ts).
  recountContent(documentId: string): Promise<ContentSummary>;
};

export function documentRpc(
  env: DocumentEnv,
  waitUntil: ((promise: Promise<unknown>) => void) | undefined,
): DocumentRoomRpc {
  return {
    route: (_documentId, request, identity) =>
      answerDocumentRequest(env, request, identity, waitUntil),
    create: (documentId, seed) => createDocumentContent(env, documentId, seed, waitUntil),
    outline: (documentId) => readDocumentOutline(env, documentId),
    hasTab: (documentId, tabId) => documentHasTab(env, documentId, tabId),
    readableImages: (documentId, imageIds, reader) =>
      readableImages(env, documentId, imageIds, reader),
    tellHolds: (documentId) => holdsTold(env, documentId),
    image: (documentId, request, identity) =>
      answerDocumentImage(documentRouteContext(env, request, identity, waitUntil), documentId),
    exportCopy: (documentId, onlyTabId, redactAuthorsFor, copierLevel, review) =>
      exportDocumentCopy(env, documentId, onlyTabId, redactAuthorsFor, copierLevel, review),
    importCopy: (documentId, copy) => importDocumentCopy(env, documentId, copy),
    item: (documentId, itemId) => readItem(env, documentId, itemId),
    respondToForm: (_documentId, request, identity) =>
      answerFormRequest(documentRouteContext(env, request, identity, waitUntil)),
    readRange: (documentId, query, identity) => {
      // No share code rides along: a source is read with what the reader holds of it, never the asker's link.
      const request = new Request(`https://room/api/documents/${documentId}/workbook`);
      const ctx = documentRouteContext(env, request, identity, waitUntil);
      return answerRangeRead(ctx, documentId, query, nestedFrom(ctx));
    },
    pdfInsertFile: (documentId, asker) => readPdfForInsert(env, documentId, asker),
    formSheetThere: (documentId, ask) => spreadsheetFormSheetThere(env, documentId, ask),
    writeFormResponse: (documentId, row) =>
      writeSpreadsheetFormRow(env, waitUntil, documentId, row),
    fileReport: (documentId, tabId, report) =>
      fileReportInRoom(env, documentId, tabId, report, waitUntil),
    sharedTabCopy: (documentId, tabId) => sharedTabCopy(env, documentId, tabId),
    shareJoined: (documentId, tabId, member, seenUpdatedAt) =>
      recordShareJoin(env, documentId, tabId, member, seenUpdatedAt),
    receiveShares: (documentId, from, messages) => receiveShares(env, documentId, from, messages),
    partShares: (documentId) => partFromOtherOwners(env, documentId),
    contentSummary: (documentId) => contentSummaryOf(env, documentId),
    recountContent: (documentId) => recountContent(env, documentId),
  };
}
