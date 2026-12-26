// A text document's and a PDF document's versions (docs/specs/034-text-documents/live-editing-and-storage.md "The api";
// docs/specs/035-pdf-documents/version-history.md "The api"):
//   GET   /api/documents/<id>/<kind>/<tabId>/versions                     the list, newest first
//   POST  /api/documents/<id>/<kind>/<tabId>/versions                     name the current version
//   GET   /api/documents/<id>/<kind>/<tabId>/versions/<versionId>         one, read whole, with the one before
//   PUT   /api/documents/<id>/<kind>/<tabId>/versions/<versionId>         name, rename or unname it
//   POST  /api/documents/<id>/<kind>/<tabId>/versions/<versionId>         restore it
// <kind> is `text-documents` or `pdf-documents`. Writes are an edit of the tab; a text document's reads are too, as
// Google's version history asks edit access, and a PDF's are a Participant's (version-history.md "Share roles"). The
// writes run on the room's queue.
import {
  parseVersionAuthorLabel,
  parseVersionName,
  type AccessLevel,
  type PdfVersionDto,
  type PdfVersionListDto,
  type PdfVersionReadDto,
  type TextDocumentVersionDto,
  type TextDocumentVersionListDto,
  type TextDocumentVersionReadDto,
} from '@livedoc/api-schema';
import { PDF_VERSION_NAME_MAX_CHARS } from '@livedoc/pdf-documents';
import { base64OfBytes, TEXT_DOCUMENT_VERSION_NAME_MAX_CHARS } from '@livedoc/text-documents';
import { adderKeyFor } from '../adder-key';
import { getDocumentMeta } from '../db/documents';
import { LiveTabAuthors } from '../live-versions/version-authors';
import {
  versionDto,
  versionReadParts,
  versionRows,
  type VersionRow,
  type VersionTables,
} from '../live-versions/version-rows';
import type { LiveTabKind } from '../live-tabs/live-tab-kind';
import { seesPast, versionStateForLevel } from '../live-tabs/live-tab-past';
import type { LiveTabVersionWriteRequest, VersionedFrame } from '../live-versions/version-write';
import { pdfVersionDto } from '../live-versions/version-wire';
import { PDF_LIVE_TAB } from '../pdf-documents/pdf-live-tab';
import { storedPdfTab } from '../pdf-documents/pdf-document-store';
import { currentPdfTerm, keptPdfChanges, PDF_VERSION_TABLES } from '../pdf-documents/pdf-terms';
import { json } from '../responses';
import { writeLiveTabVersion } from '../room-client';
import { TEXT_DOCUMENT_LIVE_TAB } from '../text-documents/text-document-live-tab';
import { TEXT_DOCUMENT_VERSIONED } from '../text-documents/text-document-versions';
import { storedTextDocumentTab } from '../text-documents/text-document-store';
import type { DocumentEnv } from '../types';
import {
  deniedEdit,
  gateEdit,
  gateGrant,
  missingDocument,
  requireOwner,
  type DocumentRouteContext,
} from './context';

type Place = { documentId: string; tabId: string };

/** What a kind's routes are: its tables, the tab it must be, its names' cap, its kind, and its wire. */
type VersionedRoutes = {
  readonly frame: VersionedFrame;
  readonly tag: string;
  readonly tables: VersionTables;
  readonly nameMax: number;
  /** The live tab kind, which says who may see its versions (`versions`). */
  readonly kind: LiveTabKind;
  readonly notFound: string;
  readonly isTab: (env: DocumentEnv, place: Place) => Promise<boolean>;
  readonly dto: (row: VersionRow) => TextDocumentVersionDto | PdfVersionDto;
  readonly list: (
    env: DocumentEnv,
    place: Place,
    listed: TextDocumentVersionListDto,
  ) => Promise<TextDocumentVersionListDto | PdfVersionListDto>;
  readonly read: (
    env: DocumentEnv,
    place: Place,
    read: TextDocumentVersionReadDto,
    row: VersionRow,
    level: AccessLevel,
  ) => Promise<TextDocumentVersionReadDto | PdfVersionReadDto>;
};

const ROUTES: Readonly<Record<string, VersionedRoutes>> = {
  'text-documents': {
    frame: 'text-document',
    tag: '[text-document]',
    tables: TEXT_DOCUMENT_VERSIONED.tables,
    nameMax: TEXT_DOCUMENT_VERSION_NAME_MAX_CHARS,
    kind: TEXT_DOCUMENT_LIVE_TAB,
    notFound: 'text_document_not_found',
    isTab: async (env, { documentId, tabId }) =>
      (await storedTextDocumentTab(env, documentId, tabId)) !== null,
    dto: versionDto,
    list: async (_env, _place, listed) => listed,
    read: async (_env, _place, read) => read,
  },
  'pdf-documents': {
    frame: 'pdf',
    tag: '[pdf]',
    tables: PDF_VERSION_TABLES,
    nameMax: PDF_VERSION_NAME_MAX_CHARS,
    kind: PDF_LIVE_TAB,
    notFound: 'pdf_not_found',
    isTab: async (env, { documentId, tabId }) =>
      (await storedPdfTab(env, documentId, tabId)) !== null,
    dto: pdfVersionDto,
    list: async (env, { tabId }, listed) => ({
      ...listed,
      versions: listed.versions as PdfVersionDto[],
      term: await currentPdfTerm(env, tabId),
    }),
    // An earlier term's version reads from that term's kept live changes, its threads an Editor's alone.
    read: async (env, { tabId }, read, row, level) => {
      const term = await currentPdfTerm(env, tabId);
      const kept = row.term < term ? await keptPdfChanges(env, tabId, row.term) : null;
      return {
        ...read,
        version: pdfVersionDto(row),
        changes: kept ? base64OfBytes(versionStateForLevel(PDF_LIVE_TAB, kept, level)) : null,
      };
    },
  },
};

async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** The caller's level on the tab, or null when it may not read the kind's versions. */
async function versionReaderLevel(
  ctx: DocumentRouteContext,
  meta: { ownerId: string; teamId: string | null },
  place: Place,
  routes: VersionedRoutes,
): Promise<AccessLevel | null> {
  const grant = await gateGrant(ctx, place.documentId, meta.ownerId, meta.teamId);
  if (!grant || (grant.tabScope !== null && grant.tabScope !== place.tabId)) return null;
  return seesPast(routes.kind, grant.role) ? grant.role : null;
}

export async function handleLiveTabVersionRoutes(
  ctx: DocumentRouteContext,
): Promise<Response | null> {
  const { segments, request, env } = ctx;
  if (segments.length < 6 || segments.length > 7) return null;
  const routes = ROUTES[segments[3]!];
  if (!routes || segments[5] !== 'versions') return null;
  const documentId = segments[2]!;
  const tabId = segments[4]!;
  const versionId = segments[6] ?? null;
  const place = { documentId, tabId };
  const owner = requireOwner(ctx);
  if (owner instanceof Response) return owner;
  const meta = await getDocumentMeta(env, documentId);
  if (!meta) return missingDocument(ctx, documentId);
  const reading = request.method === 'GET';
  const level = reading
    ? await versionReaderLevel(ctx, meta, place, routes)
    : (await gateEdit(ctx, documentId, meta.ownerId, meta.teamId, tabId))
      ? 'edit'
      : null;
  if (!level) return deniedEdit(ctx, meta, tabId);
  if (!(await routes.isTab(env, place))) return json({ error: routes.notFound }, { status: 404 });

  const authors = new LiveTabAuthors(env, routes.tables, routes.tag, Date.now);
  if (reading && segments.length === 6) {
    const rows = await versionRows(env, routes.tables, tabId);
    const listed = {
      versions: rows.reverse().map(routes.dto),
      lastEdit: await authors.lastEdit(tabId),
    };
    return json(await routes.list(env, place, listed));
  }
  if (reading) {
    const rows = await versionRows(env, routes.tables, tabId);
    const parts = versionReadParts(rows, versionId!, await authors.clients(tabId));
    if (!parts) return json({ error: 'version_not_found' }, { status: 404 });
    const { row, ...read } = parts;
    return json(await routes.read(env, place, { ...read, version: versionDto(row) }, row, level));
  }

  const body = await bodyOf(request);
  const label = parseVersionAuthorLabel((body as { author?: unknown } | null)?.author);
  const by = { key: await adderKeyFor(documentId, owner), ...label };
  const at = { ...place, frame: routes.frame };
  let write: LiveTabVersionWriteRequest;
  if (request.method === 'POST' && segments.length === 7)
    write = { ...at, action: 'restore', versionId: versionId!, by };
  else if (
    (request.method === 'POST' && segments.length === 6) ||
    (request.method === 'PUT' && segments.length === 7)
  ) {
    const name = parseVersionName(body, routes.nameMax);
    if (!name.ok) return json({ error: name.error }, { status: 400 });
    // Naming the current version needs a name; only a version's own row unnames it.
    if (segments.length === 6 && name.name === null)
      return json({ error: 'version_name_invalid' }, { status: 400 });
    write =
      segments.length === 6
        ? { ...at, action: 'name-current', name: name.name, by }
        : { ...at, action: 'name', versionId: versionId!, name: name.name, by };
  } else return null;
  const answer = await writeLiveTabVersion(env, write);
  if (answer.status === 503) return json({ error: 'room_unavailable' }, { status: 503 });
  return json(answer.body, { status: answer.status });
}
