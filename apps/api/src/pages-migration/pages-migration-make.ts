// The worker's half of the Pages migration's run (docs/specs/034-text-documents/migration.md "The run"): each article's
// text document made from the room's seed through the create every document takes, as the document's owner, in the
// document's folder when they own it, under an id keyed by the document and the article (D672: a retry finds the one
// made before and never makes a second), then read back from its own room (`check=copy`).
import { creationIntentOf, defaultCopyFolder } from '@livedoc/api-schema';
import { newTextDocumentTab } from '@livedoc/document';
import { base64OfBytes, sameWriting } from '@livedoc/text-documents';
import { getDocument, getTrashedDocumentMeta, listFoldersByOwner } from '../db';
import { documentRoom } from '../document-room/document-client';
import type { RouteContext } from '../routes/context';
import { handleDocumentCollection } from '../routes/document-collection-route';
import type { DocumentDTO } from '../types';
import type { PagesSeedArticle } from './pages-migration-run';

/** The document whose articles are made: who owns it, and where it is filed. */
export type PagesHost = Pick<DocumentDTO, 'id' | 'ownerId' | 'teamId' | 'folderId'> & {
  readonly name: string;
};

/** A text document made for an article, or found from an earlier try. */
export type PagesTextDocument = {
  readonly articleId: string;
  readonly documentId: string;
  readonly tabId: string;
  readonly name: string;
  readonly found: boolean;
};

const LOG = '[migrate-pages]';

/** A uuid keyed by the owner, the document, the article and what it names (D672). */
export async function pagesKey(parts: readonly string[]): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n'))),
  );
  const hex = [...digest.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The made text document's ids: the document's and its one tab's, both keyed. */
export async function pagesTextDocumentIds(host: PagesHost, articleId: string) {
  return {
    documentId: await pagesKey([host.ownerId, host.id, articleId, 'document']),
    tabId: await pagesKey([host.ownerId, host.id, articleId, 'tab']),
  };
}

/** Make (or find) one article's text document; a refusal is the create's status, named. */
export async function makeArticleTextDocument(
  ctx: RouteContext,
  host: PagesHost,
  article: PagesSeedArticle,
): Promise<PagesTextDocument | { readonly refused: string }> {
  const { documentId, tabId } = await pagesTextDocumentIds(host, article.articleId);
  const live = await getDocument(ctx.env, documentId);
  if (live && live.ownerId === host.ownerId) {
    console.info(`${LOG} text.found ${host.id} article=${article.articleId} text=${documentId}`);
    return { articleId: article.articleId, documentId, tabId, name: article.name, found: true };
  }
  if (live || (await getTrashedDocumentMeta(ctx.env, documentId))) return { refused: 'key_taken' };
  const tab = newTextDocumentTab(tabId, article.name, 'odf');
  const folderId = defaultCopyFolder({
    isOwner: true,
    teamId: host.teamId,
    folderId: host.folderId,
    folders: await listFoldersByOwner(ctx.env, host.ownerId),
  });
  const body = {
    id: documentId,
    name: article.name,
    tabs: [tab],
    textDocuments: [{ tabId, file: base64OfBytes(article.file) }],
    ...(folderId === null ? { intent: creationIntentOf(tab) } : { folderId }),
  };
  const url = new URL('/api/documents', ctx.url);
  const res = await handleDocumentCollection({
    ...ctx,
    url,
    segments: ['api', 'documents'],
    request: new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (res.status !== 201) return { refused: `create_${res.status}` };
  return { articleId: article.articleId, documentId, tabId, name: article.name, found: false };
}

/** Whether the made text document reads back as the article's writing, from its own room. */
export async function readsBack(
  ctx: RouteContext,
  made: PagesTextDocument,
  article: PagesSeedArticle,
): Promise<boolean> {
  const held = await documentRoom(ctx.env, made.documentId).textDocumentWriting(made.tabId);
  return sameWriting(held, article.writing);
}
