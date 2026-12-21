// A LiveDoc host for the repository link's suites: libraries with folders and teams, documents whose tabs move
// on, the overview as the api renders it, and documents that can be trashed, purged, or fail. Over `fakeIo`.

import type { VerbContext } from '@livedoc/agent-verbs';
import type { Element } from '@livedoc/document';
import { headerFactsOf, overviewView } from '@livedoc/document-views';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { transport } from '../transport';
import { NOW, TOKEN, type FakeIo, type Route } from './fake-io';
import { blobRoute, pdfDocRoute, pdfHost, type HostPdf, type PdfHost } from './pdf-host';

export const HOST = 'https://docs.nu';

export type HostTab = {
  id: string;
  name: string;
  rev: number;
  elements: Element[];
  kind?: 'event-storming' | 'text-document' | 'sheet' | 'pdf';
  // A PDF tab's stored file and live changes (pdf-host.ts).
  pdf?: HostPdf;
  // A text document tab's format (absent: ODF) and its writing, which its file holds.
  format?: 'odf' | 'ooxml';
  text?: string;
  // Its file read, or its tab read, fails with this status (the document itself reads).
  failFile?: number;
  failTab?: number;
  // A drawing tab of this text document tab (objects.md "The document around it").
  drawingOf?: string;
  folder?: string;
  theme?: string;
};
export type HostDoc = {
  id: string;
  name: string;
  folderId: string | null;
  teamId: string | null;
  presentation: string | null;
  savedAt: number;
  tabs: HostTab[];
  // A spreadsheet's workbook: its format and its rev (sheet-store.md "The workbook rev").
  workbook?: { format: 'ods' | 'xlsx'; rev: number };
  // live, trashed (410), purged or another's (404), or failing with a status or the network.
  state: 'live' | 'trashed' | 'purged' | 403 | 429 | 503 | 'network';
};
export type HostFolder = {
  id: string;
  name: string;
  parentId: string | null;
  teamId: string | null;
};

export const box = (id: string, label: string, x = 0): Element => ({
  id,
  type: 'shape',
  shape: 'square',
  x,
  y: 0,
  width: 120,
  height: 60,
  label,
});

// A text document: one text document tab, its writing in its file.
export function textDoc(
  id: string,
  name: string,
  over: Partial<HostDoc> = {},
  format?: 'ooxml',
): HostDoc {
  return hostDoc(id, name, {
    tabs: [
      {
        id: `${id}-w`,
        name,
        rev: 1,
        elements: [],
        kind: 'text-document',
        ...(format ? { format } : {}),
        text: `${name} words`,
      },
    ],
    ...over,
  });
}

// A spreadsheet: a sheet tab a sheet, its file in the workbook's format at the workbook's rev.
export function spreadsheetDoc(
  id: string,
  name: string,
  sheets: string[],
  over: Partial<HostDoc> = {},
): HostDoc {
  return hostDoc(id, name, {
    tabs: sheets.map((sheet, i) => ({
      id: `${id}-s${i}`,
      name: sheet,
      rev: 1,
      elements: [],
      kind: 'sheet',
    })),
    workbook: { format: 'ods', rev: 5 },
    ...over,
  });
}

// A PDF document: one PDF tab on the stored file `stored` (held in the host's blobs), with no live changes.
export function pdfDoc(
  id: string,
  name: string,
  stored: HostPdf['stored'],
  over: Partial<HostDoc> = {},
): HostDoc {
  return hostDoc(id, name, {
    tabs: [
      {
        id: `${id}-p`,
        name,
        rev: 1,
        elements: [],
        kind: 'pdf',
        pdf: { stored, state: EMPTY_PDF_STATE },
      },
    ],
    ...over,
  });
}

export function hostDoc(id: string, name: string, over: Partial<HostDoc> = {}): HostDoc {
  return {
    id,
    name,
    folderId: null,
    teamId: null,
    presentation: null,
    savedAt: NOW - 3_600_000,
    tabs: [{ id: `${id}-t1`, name: 'Main', rev: 1, elements: [box('b1', `${name} box`)] }],
    state: 'live',
    ...over,
  };
}

const EMPTY_PDF_STATE = PdfLiveChanges.encode(PdfLiveChanges.load());

const summary = (d: HostDoc) => ({
  id: d.id,
  ownerId: 'user-1',
  name: d.name,
  folderId: d.folderId,
  teamId: d.teamId,
  savedAt: d.savedAt,
});
const folderDto = (f: HostFolder) => ({ ...f, ownerId: 'user-1', createdAt: 1, updatedAt: 1 });

export type LinkHost = {
  route: Route;
  // The blob store and the PDF documents' doors.
  pdfs: PdfHost;
  docs: HostDoc[];
  folders: HostFolder[];
  teams: { id: string; name: string }[];
  doc(id: string): HostDoc;
  // Moves a tab on: a new revision, with its elements when given.
  edit(documentId: string, tabIndex?: number, elements?: Element[]): void;
  // Types into a text document's first tab: a new revision, holding this text.
  write(documentId: string, text: string): void;
  // Every api path asked, with its query.
  asked: string[];
  // What `POST /documents` and `POST /folders` answer instead of making one: a status and its error code.
  refuseCreate: { status: number; error: string } | null;
  // Each text document file sent back whole: its document, its base revision and summary.
  sent: {
    documentId: string;
    baseRev: number | null;
    summary: string;
    path?: string;
    take?: true;
  }[];
  // What a file sent back whole answers of the tab's threads the file lacks: kept resolved, or (taken) removed.
  sendThreads: {
    threadsResolved: number;
    threadsRemoved: number;
    repliesRemoved?: { author: string; words: string }[];
    conflicts?: { paragraph: number; kind: 'comment' }[];
  };
  // Whether a text document's file is its text as it stands (an ODF flat file the test wrote), not a stand-in naming it.
  rawFiles: boolean;
  // What a rename or a refile answers instead of making it.
  refuseMove: { status: number; error: string } | null;
  // What deleting a document, or a folder, answers instead of deleting it.
  refuseDelete: { status: number; error: string } | null;
  refuseFolderDelete: { status: number; error: string } | null;
  // What a file sent back whole answers instead of replacing the tab.
  refuseSend: { status: number; error: string } | null;
  // Each text document file merged: its document, its base's text (null: none sent), path and summary.
  merges: { documentId: string; base: string | null; path: string; summary: string }[];
  // What a merge answers: LiveDoc's paragraphs noted, and the changes it did not apply.
  mergeAnswer: {
    conflicts: { paragraph: number; kind: 'text' | 'formatting' | 'table' | 'comment' }[];
    unapplied: { kind: string; paragraph?: number }[];
    threadsResolved?: number;
    repliesRemoved?: { author: string; words: string }[];
  };
};

export function linkHost(
  docs: HostDoc[],
  folders: HostFolder[] = [],
  teams: { id: string; name: string }[] = [],
): LinkHost {
  const asked: string[] = [];
  const live = (d: HostDoc) => d.state !== 'trashed' && d.state !== 'purged';
  // A folder made as the api makes one.
  const madeFolder = (body: HostFolder) => {
    const folder = {
      id: body.id,
      name: body.name,
      parentId: body.parentId,
      teamId: body.teamId ?? null,
    };
    folders.push(folder);
    return Response.json({ folder: folderDto(folder) });
  };
  // A text document opened from a file: its text is the file's, as the download shows it. A PDF document names the
  // stored file its tab was made with.
  const madeDocument = (body: {
    id: string;
    name: string;
    folderId?: string;
    teamId?: string | null;
    tabs: {
      id: string;
      name: string;
      kind: 'text-document' | 'pdf';
      format?: 'odf' | 'ooxml';
      blob?: HostPdf['stored'];
    }[];
    textDocuments: { file: string }[];
  }) => {
    const [tab] = body.tabs;
    if (tab!.kind === 'pdf') {
      const pdf = { stored: tab!.blob!, state: EMPTY_PDF_STATE };
      docs.push(
        hostDoc(body.id, body.name, {
          folderId: body.folderId ?? null,
          teamId: body.teamId ?? null,
          tabs: [{ id: tab!.id, name: tab!.name, rev: 1, elements: [], kind: 'pdf', pdf }],
        }),
      );
      return Response.json({ document: { id: body.id } });
    }
    const text = new TextDecoder().decode(
      Uint8Array.from(atob(body.textDocuments[0]!.file), (c) => c.charCodeAt(0)),
    );
    docs.push(
      hostDoc(body.id, body.name, {
        folderId: body.folderId ?? null,
        teamId: body.teamId ?? null,
        tabs: [
          {
            id: tab!.id,
            name: tab!.name,
            rev: 1,
            elements: [],
            kind: 'text-document',
            ...(tab!.format === 'ooxml' ? { format: 'ooxml' as const } : {}),
            text,
          },
        ],
      }),
    );
    return Response.json({ document: { id: body.id } });
  };
  const pdfs = pdfHost();
  const host: LinkHost = {
    pdfs,
    docs,
    folders,
    teams,
    asked,
    refuseCreate: null,
    sent: [],
    sendThreads: { threadsResolved: 0, threadsRemoved: 0 },
    merges: [],
    mergeAnswer: { conflicts: [], unapplied: [] },
    refuseSend: null,
    refuseMove: null,
    rawFiles: false,
    refuseDelete: null,
    refuseFolderDelete: null,
    doc: (id) => docs.find((d) => d.id === id)!,
    edit: (documentId, tabIndex = 0, elements) => {
      const tab = host.doc(documentId).tabs[tabIndex]!;
      tab.rev += 1;
      if (elements) tab.elements = elements;
    },
    write: (documentId, text) => {
      const tab = host.doc(documentId).tabs[0]!;
      tab.rev += 1;
      tab.text = text;
    },
    route: async (request, url) => {
      const path = url.pathname.replace(/^\/api/, '');
      asked.push(`${request.method} ${path}${url.search}`);
      if (path === '/capabilities')
        return Response.json({
          apiBase: `${HOST}/api`,
          authEnabled: true,
          documentFormat: 2,
        });
      if (request.method === 'POST' && (path === '/documents' || path === '/folders')) {
        if (host.refuseCreate)
          return Response.json(
            { error: host.refuseCreate.error },
            { status: host.refuseCreate.status },
          );
        return path === '/folders'
          ? madeFolder((await request.json()) as HostFolder)
          : madeDocument((await request.json()) as Parameters<typeof madeDocument>[0]);
      }
      if (path === '/documents')
        return Response.json({ documents: docs.filter((d) => live(d) && !d.teamId).map(summary) });
      if (path === '/folders')
        return Response.json({ folders: folders.filter((f) => !f.teamId).map(folderDto) });
      if (path === '/teams') return Response.json({ teams });
      const blob = await blobRoute(pdfs, request, path);
      if (blob) return blob;
      // A folder deleted (folders.md "Deleting a folder"): its contents move up.
      const deleted = /^\/folders\/([^/]+)$/.exec(path);
      if (deleted && request.method === 'DELETE') {
        if (host.refuseFolderDelete)
          return Response.json(
            { error: host.refuseFolderDelete.error },
            { status: host.refuseFolderDelete.status },
          );
        const at = folders.findIndex((f) => f.id === deleted[1]);
        const [gone] = folders.splice(at, 1);
        for (const f of folders) if (f.parentId === gone!.id) f.parentId = gone!.parentId;
        for (const d of docs) if (d.folderId === gone!.id) d.folderId = gone!.parentId;
        return new Response(null, { status: 204 });
      }
      const team = /^\/teams\/([^/]+)\/library$/.exec(path);
      if (team)
        return Response.json({
          folders: folders.filter((f) => f.teamId === team[1]).map(folderDto),
          documents: docs.filter((d) => live(d) && d.teamId === team[1]).map(summary),
        });
      const match = /^\/documents\/([^/]+)(\/.*)?$/.exec(path);
      if (!match) return undefined;
      const doc = docs.find((d) => d.id === decodeURIComponent(match[1]!));
      if (!doc || doc.state === 'purged')
        return Response.json({ error: 'not_found' }, { status: 404 });
      if (doc.state === 'trashed')
        return Response.json({ error: 'document_trashed' }, { status: 410 });
      if (doc.state === 'network') throw new TypeError('fetch failed');
      if (typeof doc.state === 'number')
        return Response.json({ error: 'busy' }, { status: doc.state });
      const rest = match[2] ?? '';
      // A document to the Trash (native-files.md "Deletes").
      if (request.method === 'DELETE' && rest === '') {
        if (host.refuseDelete)
          return Response.json(
            { error: host.refuseDelete.error },
            { status: host.refuseDelete.status },
          );
        doc.state = 'trashed';
        return new Response(null, { status: 204 });
      }
      // A rename or a refile (native-files.md "Renames and moves").
      if (request.method === 'PUT' && (rest === '' || rest === '/folder')) {
        if (host.refuseMove)
          return Response.json(
            { error: host.refuseMove.error },
            { status: host.refuseMove.status },
          );
        const body = (await request.json()) as {
          name?: string;
          folderId?: string | null;
          teamId?: string | null;
        };
        if (rest === '') {
          doc.name = body.name!;
          return Response.json({ document: summary(doc) });
        }
        // A refile answers with no body, as the api does.
        doc.folderId = body.folderId ?? null;
        doc.teamId = body.teamId ?? null;
        return new Response(null, { status: 204 });
      }
      // A text document file sent back whole (native-files.md "A text document"): its text becomes the tab's.
      const changesets = /^\/tabs\/([^/]+)\/changesets$/.exec(rest);
      if (changesets && request.method === 'POST') {
        const body = (await request.json()) as {
          file: string;
          baseRev?: number;
          summary: string;
          merge?: true;
          base?: string;
          path?: string;
          take?: true;
        };
        const t = doc.tabs.find((x) => x.id === decodeURIComponent(changesets[1]!))!;
        const textOf = (b64: string) =>
          new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        // A file merged by its text (native-files.md "A text document", both moved): the tab moves on, holding it.
        if (body.merge) {
          host.merges.push({
            documentId: doc.id,
            base: body.base === undefined ? null : textOf(body.base),
            path: body.path!,
            summary: body.summary,
          });
          if (host.refuseSend)
            return Response.json(
              { error: host.refuseSend.error },
              { status: host.refuseSend.status },
            );
          t.rev += 1;
          t.text = `merged: ${textOf(body.file)}`;
          const {
            conflicts,
            unapplied,
            threadsResolved = 0,
            repliesRemoved = [],
          } = host.mergeAnswer;
          return Response.json({
            dryRun: false,
            changeset: { id: 'tc_2' },
            results: ['merged ¶1'],
            text: 'merged ¶1',
            merge: {
              conflicts,
              unapplied,
              baseless: body.base === undefined,
              threadsResolved,
              repliesRemoved,
            },
          });
        }
        host.sent.push({
          documentId: doc.id,
          baseRev: body.baseRev ?? null,
          summary: body.summary,
          ...(body.path === undefined ? {} : { path: body.path }),
          ...(body.take ? { take: true as const } : {}),
        });
        if (host.refuseSend)
          return Response.json(
            { error: host.refuseSend.error },
            { status: host.refuseSend.status },
          );
        if (body.baseRev !== undefined && body.baseRev !== t.rev)
          return Response.json({ error: 'stale_tab' }, { status: 412 });
        t.rev += 1;
        const sentText = new TextDecoder().decode(
          Uint8Array.from(atob(body.file), (c) => c.charCodeAt(0)),
        );
        t.text = `from file: ${sentText}`;
        return Response.json({
          dryRun: false,
          changeset: { id: 'tc_1' },
          results: ['replaced ¶1'],
          file: { repliesRemoved: [], conflicts: [], ...host.sendThreads },
        });
      }
      const tabIds = doc.tabs.map((t) => t.id);
      const plain = (t: HostTab, i: number) => ({
        id: t.id,
        name: t.name,
        elements: t.elements,
        ...(t.kind ? { kind: t.kind } : {}),
        ...(t.format ? { format: t.format } : {}),
        ...(t.theme ? { theme: t.theme } : {}),
        rev: t.rev,
        documentId: doc.id,
        orderIndex: i,
        updatedAt: doc.savedAt,
      });
      if (rest === '' && url.searchParams.get('view') === 'overview')
        return Response.json(
          overviewView(
            doc,
            doc.tabs.map((t, i) => ({
              id: t.id,
              outOfScope: false,
              facts: headerFactsOf(plain(t, i), { rev: t.rev, tabIds }),
              ...(t.drawingOf ? { drawingOf: t.drawingOf } : {}),
            })),
            { now: NOW },
          ).json,
        );
      if (rest === '')
        return Response.json({
          document: {
            ...summary(doc),
            presentation: doc.presentation,
            tabs: doc.tabs.map((t, i) => ({
              id: t.id,
              documentId: doc.id,
              name: t.name,
              orderIndex: i,
              updatedAt: doc.savedAt,
              ...(t.folder ? { folder: t.folder } : {}),
              ...(t.kind ? { kind: t.kind } : {}),
            })),
          },
        });
      if (rest === '/room-ticket') return Response.json({ ticket: `ticket-${doc.id}` });
      const pdf = await pdfDocRoute(pdfs, doc.tabs, request, rest);
      if (pdf) return pdf;
      // A spreadsheet's workbook and its file (sheet-store.md "The workbook rev"): the rev the file's ETag names.
      if (rest === '/workbook' || rest === '/workbook/file') {
        const book = doc.workbook;
        if (!book) return Response.json({ error: 'workbook_not_found' }, { status: 404 });
        if (rest === '/workbook')
          return Response.json({
            workbook: { format: book.format },
            rev: book.rev,
            sheets: doc.tabs.map((t) => ({ id: `${t.id}-sheet`, tabId: t.id, title: t.name })),
          });
        const format = url.searchParams.get('format') ?? book.format;
        return new Response(`${format} of ${doc.name}`, { headers: { ETag: `W/"${book.rev}"` } });
      }
      // A text document's file (agents-and-sync.md "Repository sync"): its bytes at its revision, named by the ETag.
      const textFile = /^\/text-documents\/([^/]+)\/file$/.exec(rest);
      if (textFile) {
        const t = doc.tabs.find((x) => x.id === decodeURIComponent(textFile[1]!));
        if (t?.kind !== 'text-document')
          return Response.json({ error: 'text_document_not_found' }, { status: 404 });
        if (t.failFile) return Response.json({ error: 'busy' }, { status: t.failFile });
        const type = url.searchParams.get('type') ?? 'odt';
        // A host serving real files answers the tab's text as its file, as a writer would.
        const body = host.rawFiles ? (t.text ?? '') : `${type} of ${doc.name}: ${t.text ?? ''}`;
        return new Response(body, {
          headers: { ETag: `W/"${t.rev}"` },
        });
      }
      const tab = /^\/tabs\/([^/]+)$/.exec(rest);
      const index = doc.tabs.findIndex((t) => t.id === tab?.[1]);
      if (index < 0) return Response.json({ error: 'not_found' }, { status: 404 });
      const t = doc.tabs[index]!;
      if (t.failTab) return Response.json({ error: 'busy' }, { status: t.failTab });
      return new Response(JSON.stringify({ tab: plain(t, index) }), {
        headers: { ETag: `W/"${t.rev}"` },
      });
    },
  };
  return host;
}

// A command's context over the fake io, signed in, as `main` builds it.
export function linkContext(io: FakeIo, log: (line: string) => void = () => {}): VerbContext {
  const http = transport(io, `${HOST}/api`, () => {});
  return {
    api: http.forToken(TOKEN),
    host: HOST,
    useShareCode: http.useShareCode,
    log,
    notice: (line) => io.stderr(`${line}\n`),
    now: io.now,
    newId: () => crypto.randomUUID(),
    sleep: io.sleep,
    readInput: async () => '',
    copies: null,
  };
}
