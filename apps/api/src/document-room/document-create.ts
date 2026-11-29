// A create's content, stored by the document's room before the worker writes the document's D1 row
// (docs/specs/006-document/document-storage.md, D11): the document row with its dates, slide
// deck and type catalogue, the seeded tabs, and on a genuine create the seed items and sheets. Everything is
// validated by the worker first; what the stores themselves refuse (a full item store, a sheet over its caps, a tab
// over the row cap) comes back as the refusal the request answers.

import type { SheetCreateRequest } from '@livedoc/api-schema';
import type { Tab } from '@livedoc/document';
import type { ItemCreate } from '@livedoc/items';
import type { ContentSummary } from '../db/content-summary';
import { seedTabs } from '../db/tabs';
import { TabTooLargeError } from '../limits';
import { seedItems } from '../routes/item-routes';
import { seedSheets } from '../routes/sheet-routes';
import { seedPdfDocuments, type PdfSeed } from '../pdf-documents/seed-pdf-documents';
import { seedTextDocuments, type TextDocumentSeed } from '../text-documents/seed-text-documents';
import { insertWorkbookStatement } from '../db/workbook';
import type { WorkbookRecord } from '@livedoc/sheets';
import type { DocumentEnv } from '../types';
import { contentSummaryOf } from './content-summary';
import { refreshLiveTabDigest } from '../live-tabs/live-tab-digest';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { documentRouteContext, type RouteIdentity } from './document-route';

export type DocumentSeed = {
  // Who is creating it, as the worker resolved them.
  identity: RouteIdentity;
  owner: string;
  // The caller's own id again (an offline sync's retry): the document row keeps its deck and catalogue, and no item
  // or sheet is seeded twice.
  recommit: boolean;
  savedAt: number;
  createdAt: number;
  presentation: string | null;
  // The validated type catalogue, as stored (JSON), or null for the default types.
  itemTypes: string | null;
  tabs: Tab[] | null;
  items: ItemCreate[];
  sheets: SheetCreateRequest[];
  // Text document tabs opened from files (seed-text-documents.ts); absent when the create opens none.
  textDocuments?: TextDocumentSeed[];
  // PDF tabs made with their live changes (seed-pdf-documents.ts); absent when the create carries none.
  pdfDocuments?: PdfSeed[];
  // A spreadsheet's workbook row (docs/specs/029-sheets/sheet-store.md "In a spreadsheet"); absent for any other document.
  workbook?: WorkbookRecord | null;
};

export type CreateOutcome =
  { ok: true; summary: ContentSummary } | { ok: false; status: number; body: unknown };

export async function createDocumentContent(
  env: DocumentEnv,
  documentId: string,
  seed: DocumentSeed,
  waitUntil: ((promise: Promise<unknown>) => void) | undefined,
): Promise<CreateOutcome> {
  // A re-commit keeps the deck and catalogue it has; only its last save moves.
  await env.DOCUMENT_DB.prepare(
    `INSERT INTO document (id, presentation, item_types, saved_at, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET saved_at = excluded.saved_at`,
  )
    .bind(documentId, seed.presentation, seed.itemTypes, seed.savedAt, seed.createdAt)
    .run();
  if (seed.tabs) {
    try {
      await seedTabs(env, documentId, seed.tabs, seed.savedAt);
    } catch (error) {
      if (error instanceof TabTooLargeError)
        return { ok: false, status: 413, body: { error: 'payload_too_large' } };
      throw error;
    }
  }
  // The workbook row before the sheets, so a spreadsheet's tabs reference its sheets as they are made.
  if (seed.workbook) {
    await insertWorkbookStatement(env, documentId, seed.workbook, seed.createdAt).run();
    console.info('[workbook] created', {
      documentId,
      format: seed.workbook.format,
      sheets: seed.sheets.length,
    });
  }
  if (!seed.recommit && (seed.items.length > 0 || seed.sheets.length > 0)) {
    // The seed writers are the item and sheet routes' own; they take a route context.
    const request = new Request(`https://room.invalid/api/documents/${documentId}`, {
      method: 'POST',
    });
    const ctx = documentRouteContext(env, request, seed.identity, waitUntil);
    const refused =
      (seed.items.length > 0 ? await seedItems(ctx, documentId, seed.owner, seed.items) : null) ??
      (seed.sheets.length > 0 ? await seedSheets(ctx, documentId, seed.owner, seed.sheets) : null);
    if (refused) {
      const body: unknown = await refused.json().catch(() => null);
      console.warn('[documents] create seed refused', { documentId, status: refused.status });
      return { ok: false, status: refused.status, body };
    }
  }
  if (!seed.recommit && seed.textDocuments && seed.textDocuments.length > 0) {
    const seeded = await seedTextDocuments(env, documentId, seed.owner, seed.textDocuments);
    if (!seeded.ok) return seeded;
    // Its digest now, not at the outbox's first drain: a text document made with writing (a file, a template, a copy)
    // has content in the summary it is born with, so the Explorer asks for its preview at once
    // (docs/specs/034-text-documents/live-editing-and-storage.md "The digest"; card 66).
    for (const { tabId } of seed.textDocuments)
      await refreshLiveTabDigest(env, TEXT_DOCUMENT_LIVE_TAB, documentId, tabId, { refs: false });
  }
  if (!seed.recommit && seed.pdfDocuments && seed.pdfDocuments.length > 0)
    await seedPdfDocuments(env, documentId, seed.pdfDocuments);
  return { ok: true, summary: await contentSummaryOf(env, documentId) };
}
