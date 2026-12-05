// A LiveDoc host's PDF documents for the repository link's suites (docs/specs/035-pdf-documents/files-print-and-sync.md
// "Repository sync"): the blob store, a PDF tab's live changes read with their revision, and the stored file replaced
// through a judge that refuses as the room's does (live-editing-and-storage.md "Replacing the stored file").

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { BlobKey } from '@livedoc/document';
import { blobKeyOf } from '@livedoc/document';
import { MARK_FACE_HASHES } from '@livedoc/pdf-documents/mark-face-hashes';
import {
  Mark,
  PageName,
  PdfChange,
  PdfLiveChanges,
  PdfStoredReplacement,
} from '@livedoc/pdf-documents';

/** A PDF tab's stored file and its live changes as one update. */
export type HostPdf = { stored: BlobKey; state: Uint8Array };

/** A PDF document's tab as the host holds it. */
export type HostPdfTab = { id: string; rev: number; pdf?: HostPdf };

export type PdfHost = {
  // The blob store's bytes, by key.
  blobs: Map<string, Uint8Array<ArrayBuffer>>;
  // Each replacement asked: its tab, reason and keys.
  replaced: { tabId: string; reason: string; from: string; blob: string }[];
  // What a replacement answers instead of being judged.
  refuseStored: { status: number; error: string } | null;
  // What storing bytes answers instead of storing them.
  refuseStore: { status: number; error: string } | null;
  // Whether the host serves the mark faces (`GET /api/pdf/faces/:key`), and what it answers instead: a status, or
  // other bytes than the key's.
  faces: 'served' | 'tampered' | number;
};

export function pdfHost(): PdfHost {
  return { blobs: new Map(), replaced: [], refuseStored: null, refuseStore: null, faces: 'served' };
}

/** Holds the bytes in the blob store; answers their key. */
export async function holdBlob(host: PdfHost, bytes: Uint8Array<ArrayBuffer>): Promise<BlobKey> {
  const key = await blobKeyOf(bytes);
  host.blobs.set(key, bytes);
  return key;
}

/** A highlight added to the tab's live changes, on the page named by object 4: a new revision. */
/** The live changes of `tab` with `change` made, on page `p:4`. */
export function changed(tab: HostPdfTab, change: PdfChange): void {
  const doc = PdfLiveChanges.load([tab.pdf!.state]);
  if (!PdfLiveChanges.stored(doc))
    PdfLiveChanges.setStored(doc, { blob: tab.pdf!.stored, pages: 1 });
  PdfChange.apply(doc, change);
  tab.pdf = { ...tab.pdf!, state: PdfLiveChanges.encode(doc) };
  tab.rev += 1;
}

export function highlight(tab: HostPdfTab, id = 'm1'): void {
  const doc = PdfLiveChanges.load([tab.pdf!.state]);
  if (!PdfLiveChanges.stored(doc))
    PdfLiveChanges.setStored(doc, { blob: tab.pdf!.stored, pages: 1 });
  PdfLiveChanges.addMark(
    doc,
    Mark.highlight({
      id,
      page: PageName.ofObject(4),
      quads: [[72, 730, 300, 730, 72, 716, 300, 716]],
      text: 'words',
      colour: '#fff3a3',
      opacity: 1,
      author: 'Ada',
      createdAt: 1_795_000_000_000,
    })!,
  );
  tab.pdf = { ...tab.pdf!, state: PdfLiveChanges.encode(doc) };
  tab.rev += 1;
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

// The Fontsource files the editor ships, read where the PDF package installs them.
const fromPdf = createRequire(
  new URL('../../../../packages/pdf-documents/package.json', import.meta.url),
);
const FACE_FILES = new Map(Object.entries(MARK_FACE_HASHES).map(([file, key]) => [key, file]));

/** The api's mark faces (files-print-and-sync.md "Repository sync", The mark faces). */
function faceRoute(host: PdfHost, path: string): Response | undefined {
  const face = /^\/pdf\/faces\/([^/]+)$/.exec(path);
  if (!face) return undefined;
  const file = FACE_FILES.get(face[1]!);
  if (!file) return json({ error: 'face_not_found' }, 404);
  if (typeof host.faces === 'number') return json({ error: 'faces_unavailable' }, host.faces);
  if (host.faces === 'tampered') return new Response(new Uint8Array([1, 2, 3]));
  return new Response(readFileSync(fromPdf.resolve(`@fontsource/${file}`)));
}

/** The blob store's own doors: held, stored whole (`PUT /files/:key`); and the api's mark faces. */
export async function blobRoute(
  host: PdfHost,
  request: Request,
  path: string,
): Promise<Response | undefined> {
  const face = faceRoute(host, path);
  if (face) return face;
  const file = /^\/files\/([0-9a-f]{64})$/.exec(path);
  if (!file) return undefined;
  const key = file[1]!;
  if (request.method === 'GET') return json({ held: host.blobs.has(key) });
  if (host.refuseStore) return json({ error: host.refuseStore.error }, host.refuseStore.status);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if ((await blobKeyOf(bytes)) !== key) return json({ error: 'key_mismatch' }, 422);
  host.blobs.set(key, bytes);
  return json({ stored: true }, 201);
}

/** A document's PDF doors and its blobs: `rest` is the path after `/documents/:id`. */
export async function pdfDocRoute(
  host: PdfHost,
  tabs: readonly HostPdfTab[],
  request: Request,
  rest: string,
): Promise<Response | undefined> {
  const blob = /^\/files\/([0-9a-f]{64})$/.exec(rest);
  if (blob) {
    const bytes = host.blobs.get(blob[1]!);
    return bytes ? new Response(bytes) : json({ error: 'blob_not_held' }, 404);
  }
  const door = /^\/pdf-documents\/([^/]+)\/(state|stored)$/.exec(rest);
  if (!door) return undefined;
  const tab = tabs.find((t) => t.id === decodeURIComponent(door[1]!));
  if (!tab?.pdf) return json({ error: 'pdf_not_found' }, 404);
  const pdf = tab.pdf;
  if (door[2] === 'state')
    return new Response(pdf.state.slice(), {
      headers: { ETag: `W/"${tab.rev}"`, 'X-Stored-File': pdf.stored },
    });
  const asked = (await request.json()) as {
    from: BlobKey;
    blob: BlobKey;
    size: number;
    pages: number;
    reason: string;
    at: string;
  };
  host.replaced.push({ tabId: tab.id, reason: asked.reason, from: asked.from, blob: asked.blob });
  if (host.refuseStored) return json({ error: host.refuseStored.error }, host.refuseStored.status);
  const before = PdfLiveChanges.load([pdf.state]);
  if (asked.from !== pdf.stored) return json({ error: 'stored_file_changed' }, 409);
  if ((await PdfLiveChanges.fingerprint(before)) !== asked.at)
    return json({ error: 'live_changes_moved' }, 409);
  if (host.blobs.get(asked.blob)?.byteLength !== asked.size)
    return json({ error: 'blob_missing' }, 409);
  const state = PdfStoredReplacement.stateOn(before, { blob: asked.blob, pages: asked.pages });
  tab.pdf = { stored: asked.blob, state: PdfLiveChanges.encode(state) };
  tab.rev += 1;
  const { blob: key, size, pages, reason } = asked;
  return json({ stored: { blob: key, size, pages, reason } });
}

/** A pinned file added to the tab's live changes, naming the blob `key`: what a bake takes from the blob store. */
export function pinned(tab: HostPdfTab, key: BlobKey): void {
  const doc = PdfLiveChanges.load([tab.pdf!.state]);
  PdfLiveChanges.addMark(
    doc,
    Mark.pinned({
      id: 'p1',
      page: PageName.ofObject(4),
      rect: [300, 700, 320, 720],
      file: { key, name: 'notes.txt', size: 5, type: 'text/plain' },
      colour: '#fff3a3',
      opacity: 1,
      author: 'Ada',
      createdAt: 1_795_000_000_000,
    })!,
  );
  tab.pdf = { ...tab.pdf!, state: PdfLiveChanges.encode(doc) };
  tab.rev += 1;
}

/** Typed words added to the tab's live changes: their face comes from the document's blobs, or the bake is refused. */
export function typed(tab: HostPdfTab): void {
  const doc = PdfLiveChanges.load([tab.pdf!.state]);
  PdfLiveChanges.addMark(
    doc,
    Mark.text({
      id: 'w1',
      page: PageName.ofObject(4),
      rect: [72, 600, 300, 640],
      words: 'Set in Lora',
      size: 12,
      font: 'lora',
      colour: '#1d1d1f',
      opacity: 1,
      author: 'Ada',
      createdAt: 1_795_000_000_000,
    })!,
  );
  tab.pdf = { ...tab.pdf!, state: PdfLiveChanges.encode(doc) };
  tab.rev += 1;
}
