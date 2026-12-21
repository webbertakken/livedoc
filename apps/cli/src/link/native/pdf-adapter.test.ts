import { beforeAll, describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import { ApiError, createApiClient } from '@livedoc/api-client';
import { blobKeyOf, FILE_TAB_MAX_BYTES, type BlobKey } from '@livedoc/document';
import { PdfChange, PdfLiveChanges, TextBoxEntry } from '@livedoc/pdf-documents';
import { createPdfEngine } from '@livedoc/pdf-documents/engine';
import { markFaceFiles, protectedPdf, readerWasm, textPdf } from '@livedoc/pdf-documents/testing';
import { parseLinkFile } from '../link-file';
import {
  blobRoute,
  changed,
  highlight,
  holdBlob,
  pdfDocRoute,
  pdfHost,
  pinned,
  typed,
} from '../../testing/pdf-host';
import type { HostPdfTab, PdfHost } from '../../testing/pdf-host';
import { PDF_DOCUMENT_ADAPTER as PDF } from './pdf-adapter';
import { changeCountOf, readPdfBake } from './pdf-bake';
import { nativeAdapterOf } from './registry';

// docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync": a PDF document is its `.pdf`, the bake made
// here, deterministic, the stored file where nothing changed; a `.pdf` whose bytes are a PDF is adopted; a changed
// file becomes the stored file through the room's replacement, reason `sync`, never over changes it lacks.

const link = parseLinkFile(
  '[covers]\nfolder = "f"\n[mirror]\nlevel = "files"\n',
  '/r/livedoc.toml',
);
const ref = { documentId: 'd', tabId: 't' };
const EMPTY = PdfLiveChanges.encode(PdfLiveChanges.load());

let FIRST: Uint8Array<ArrayBuffer>;
let OTHER: Uint8Array<ArrayBuffer>;
let LOCKED: Uint8Array<ArrayBuffer>;
beforeAll(async () => {
  FIRST = await textPdf(1);
  OTHER = await textPdf(2);
  LOCKED = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
});

type World = {
  host: PdfHost;
  tab: HostPdfTab;
  ctx: VerbContext;
  lines: string[];
  asked: string[];
  created: unknown[];
  answer: { at?: (path: string, method: string) => Response | undefined };
};

async function world(stored = FIRST): Promise<World> {
  const host = pdfHost();
  const key = await holdBlob(host, stored);
  const tab: HostPdfTab = { id: 't', rev: 3, pdf: { stored: key, state: EMPTY } };
  const lines: string[] = [];
  const asked: string[] = [];
  const created: unknown[] = [];
  const answer: World['answer'] = {};
  const api = createApiClient({
    baseUrl: 'https://docs.nu/api',
    fetch: async (request) => {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api/, '');
      asked.push(`${request.method} ${path}`);
      const over = answer.at?.(path, request.method);
      if (over) return over;
      if (request.method === 'POST' && path === '/documents') {
        created.push(await request.json());
        return Response.json({ document: { id: 'new' } }, { status: 201 });
      }
      const document = /^\/documents\/d(\/.*)$/.exec(path);
      const routed = document
        ? await pdfDocRoute(host, [tab], request, document[1]!)
        : await blobRoute(host, request, path);
      return routed ?? Response.json({ error: 'not_found' }, { status: 404 });
    },
    headers: () => ({}),
  });
  let id = 0;
  const ctx = {
    api,
    log: (line: string) => lines.push(line),
    newId: () => `id${++id}`,
  } as unknown as VerbContext;
  return { host, tab, ctx, lines, asked, created, answer };
}

describe('the PDF document adapter', () => {
  it('is the adapter of PDF tabs, writing `.pdf` and merging nothing', () => {
    expect(nativeAdapterOf('pdf')).toBe(PDF);
    expect(PDF.merge).toBeUndefined();
    expect([PDF.kind, PDF.noun, PDF.merges]).toEqual(['pdf-document', 'a PDF document', null]);
    expect(PDF.holdsTab({ kind: 'pdf' })).toBe(false);
    expect(PDF.extensionFromPath('docs/Contract.PDF', link)).toBe('.pdf');
    expect(PDF.extensionFromPath('docs/Contract.fodt', link)).toBeNull();
  });

  it('takes `.pdf` whatever the tab', async () => {
    const { ctx } = await world();
    expect(await PDF.extensionOf(ctx, ref, link)).toBe('.pdf');
  });

  it('adopts a `.pdf` whose bytes are a PDF, within the limit, and nothing else', () => {
    const pdf = new TextEncoder().encode('%PDF-1.7\n');
    expect(PDF.adopts({ path: 'a/Contract.pdf', bytes: pdf })).toBe(true);
    expect(PDF.adopts({ path: 'a/Contract.pdf', bytes: new TextEncoder().encode('hello') })).toBe(
      false,
    );
    expect(PDF.adopts({ path: 'a/Contract.txt', bytes: pdf })).toBe(false);
    expect(PDF.adopts({ path: 'a/Contract.pdf', bytes: null })).toBe(false);
    const huge = { length: FILE_TAB_MAX_BYTES + 1 } as Uint8Array;
    expect(PDF.adopts({ path: 'a/Contract.pdf', bytes: huge })).toBe(false);
  });

  it('compares a PDF by its bytes, never its text', async () => {
    expect(await PDF.textOf(FIRST, '.pdf')).toBeNull();
  });
});

describe('writing a PDF document out', () => {
  it('writes the stored file itself while nothing changed, at the tab’s revision', async () => {
    const { ctx } = await world();
    expect(await PDF.read(ctx, ref, '.pdf')).toEqual({ bytes: FIRST, rev: 3 });
  });

  it('writes the bake of the live changes, the same bytes every time', async () => {
    const { ctx, tab, lines } = await world();
    highlight(tab);
    const one = await PDF.read(ctx, ref, '.pdf');
    const two = await PDF.read(ctx, ref, '.pdf');
    expect(one.rev).toBe(4);
    expect(one.bytes).not.toEqual(FIRST);
    expect(two.bytes).toEqual(one.bytes);
    expect(lines.some((line) => /^pdf-baked d bytes=\d+ ms=\d+$/.test(line))).toBe(true);
  });

  it('takes the pictures the live changes name from the document’s blobs, baking without one it lacks', async () => {
    const { ctx, tab, host, asked } = await world();
    const held = await holdBlob(host, new Uint8Array([104, 101, 108, 108, 111]));
    pinned(tab, held);
    expect((await readPdfBake(ctx, ref)).kind).toBe('baked');
    expect(asked).toContain(`GET /documents/d/files/${held}`);
    host.blobs.delete(held);
    expect((await readPdfBake(ctx, ref)).kind).toBe('unbaked');
  });

  // files-print-and-sync.md "Repository sync", The mark faces: the document's blobs first, then LiveDoc's host, each
  // face kept only when its bytes hash to its key.
  it('sets typed words in faces from the host, the document’s blobs first', async () => {
    const { ctx, tab, asked, lines, host } = await world();
    typed(tab);
    const baked = await PDF.read(ctx, ref, '.pdf');
    expect(baked.lacks).toBeUndefined();
    expect(baked.bytes).not.toEqual(FIRST);
    const faces = asked.filter((line) => line.startsWith('GET /pdf/faces/'));
    expect(faces.length).toBeGreaterThan(0);
    for (const face of faces)
      expect(asked).toContain(`GET /documents/d/files/${face.slice('GET /pdf/faces/'.length)}`);
    expect(lines.some((line) => line.startsWith('pdf-baked d '))).toBe(true);
    // A face the document's blobs hold is never asked of the host.
    const key = faces[0]!.slice('GET /pdf/faces/'.length) as BlobKey;
    const bytes = await (await ctx.api.fetch(`/pdf/faces/${key}`)).arrayBuffer();
    host.blobs.set(key, new Uint8Array(bytes));
    asked.length = 0;
    await PDF.read(ctx, ref, '.pdf');
    expect(asked).not.toContain(`GET /pdf/faces/${key}`);
  });

  it('writes the stored file when the host answers no face, or other bytes than its key', async () => {
    const { ctx, tab, lines, host } = await world();
    typed(tab);
    host.faces = 503;
    expect(await PDF.read(ctx, ref, '.pdf')).toEqual({ bytes: FIRST, rev: 4, lacks: 1 });
    expect(lines.some((line) => /^pdf-face-unanswered [0-9a-f]{8} status=503$/.test(line))).toBe(
      true,
    );
    host.faces = 'tampered';
    expect(await PDF.read(ctx, ref, '.pdf')).toEqual({ bytes: FIRST, rev: 4, lacks: 1 });
    expect(lines.some((line) => /^pdf-face-mismatch [0-9a-f]{8}$/.test(line))).toBe(true);
    expect(lines.some((line) => line.startsWith('pdf-bake-refused d reason='))).toBe(true);
  });

  // editing-text.md "In the file": an edited text box is written by the reader from the package's own dependency,
  // the bytes a browser's engine writes.
  it('writes an edited text box as the browser does, byte for byte', async () => {
    const { ctx, tab, lines } = await world();
    changed(
      tab,
      PdfChange.editTextBox('p:4', TextBoxEntry.of([[0]], [{ text: 'Synced words', look: 0 }])),
    );
    const written = await PDF.read(ctx, ref, '.pdf');
    const engine = await createPdfEngine({ wasm: readerWasm(), faces: markFaceFiles });
    expect((await engine.open(FIRST)).ok).toBe(true);
    const browser = await engine.bake(tab.pdf!.state);
    if (!browser.ok) throw new Error(browser.refusal);
    expect(browser.kind).toBe('rewrite');
    expect(Buffer.from(written.bytes).equals(Buffer.from(browser.bytes))).toBe(true);
    expect(lines.some((line) => /^\[pdf\] text-rewrite count=1 lost=0 ms=\d+$/.test(line))).toBe(
      true,
    );
    expect(changeCountOf(tab.pdf!.state)).toBe(1);
  });

  it('writes the stored file of a PDF it cannot bake, saying how many changes it lacks', async () => {
    const { ctx, tab, lines } = await world(LOCKED);
    highlight(tab);
    expect(await PDF.read(ctx, ref, '.pdf')).toEqual({ bytes: LOCKED, rev: 4, lacks: 1 });
    expect(lines).toContain('pdf-bake-refused d reason=protected lacks=1');
  });

  it('counts marks, field values, pages removed and pages turned as changes', () => {
    const doc = PdfLiveChanges.load();
    expect(changeCountOf(PdfLiveChanges.encode(doc))).toBe(0);
  });

  it('fails a read it cannot record, never guessing', async () => {
    const { ctx, answer, tab, host } = await world();
    const state = (headers: Record<string, string>, body = EMPTY) =>
      (answer.at = (path) =>
        path.endsWith('/state') ? new Response(body.slice(), { headers }) : undefined);
    const failure = async () => {
      try {
        await PDF.read(ctx, ref, '.pdf');
        return null;
      } catch (error) {
        return error instanceof ApiError ? [error.status, error.code] : error;
      }
    };
    state({ 'X-Stored-File': tab.pdf!.stored });
    expect(await failure()).toEqual([502, 'native_no_revision']);
    state({ ETag: 'W/"3"' });
    expect(await failure()).toEqual([502, 'native_no_stored_file']);
    // The state stands on another file than the tab names: a replacement landed between the reads.
    const moved = PdfLiveChanges.load();
    PdfLiveChanges.setStored(moved, { blob: 'f'.repeat(64) as BlobKey, pages: 1 });
    state({ ETag: 'W/"3"', 'X-Stored-File': tab.pdf!.stored }, PdfLiveChanges.encode(moved));
    expect(await failure()).toEqual([409, 'native_state_moved']);
    answer.at = undefined;
    host.blobs.delete(tab.pdf!.stored);
    expect(await failure()).toEqual([502, 'native_stored_file_missing']);
    answer.at = (path) =>
      path.endsWith('/state')
        ? Response.json({ error: 'document_trashed' }, { status: 410 })
        : undefined;
    expect(await failure()).toEqual([410, 'document_trashed']);
    answer.at = (path) =>
      path.includes('/files/') ? Response.json({ error: 'busy' }, { status: 503 }) : undefined;
    expect(await failure()).toEqual([503, 'busy']);
  });
});

describe('a changed file sent back', () => {
  const send = (over: { baseRev: number | null; bytes?: Uint8Array }) => ({
    bytes: OTHER,
    path: 'docs/Contract.pdf',
    take: over.baseRev === null,
    summary: 'From docs/Contract.pdf',
    ...over,
  });

  it('makes the file the stored file, reason sync, from the revision it was written at', async () => {
    const { ctx, tab, host, lines } = await world();
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).toEqual({
      ok: true,
      threadsResolved: 0,
      threadsRemoved: 0,
      repliesRemoved: [],
      conflicts: [],
    });
    const otherKey = await blobKeyOf(OTHER);
    expect(tab.pdf!.stored).toBe(otherKey);
    expect(host.replaced).toEqual([
      { tabId: 't', reason: 'sync', from: await blobKeyOf(FIRST), blob: otherKey },
    ]);
    expect(lines).toContain(`pdf-stored d reason=sync to=${otherKey.slice(0, 8)}`);
    // Written again, it is the new stored file itself.
    expect((await PDF.read(ctx, ref, '.pdf')).bytes).toEqual(OTHER);
  });

  it('sends a file written from a bake, the live changes it holds named', async () => {
    const { ctx, tab } = await world();
    highlight(tab);
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 4 }))).toMatchObject({ ok: true });
    expect(tab.pdf!.stored).toBe(await blobKeyOf(OTHER));
  });

  it('is stale when LiveDoc moved since the file was written, or meanwhile', async () => {
    const { ctx, tab, host } = await world();
    highlight(tab);
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).toEqual({ ok: false, stale: true });
    host.refuseStored = { status: 409, error: 'live_changes_moved' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 4 }))).toEqual({ ok: false, stale: true });
    host.refuseStored = { status: 409, error: 'stored_file_changed' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 4 }))).toEqual({ ok: false, stale: true });
  });

  it('never sends a file that lacks changes LiveDoc holds', async () => {
    const { ctx, tab, host } = await world(LOCKED);
    highlight(tab);
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 4 }))).toEqual({
      ok: false,
      stale: false,
      status: 409,
      message: '1 change in LiveDoc is not in this file',
    });
    highlight(tab, 'm2');
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: null }))).toMatchObject({
      status: 409,
      message: '2 changes in LiveDoc are not in this file',
    });
    expect(host.replaced).toEqual([]);
  });

  it('refuses a file that is no PDF, or does not open as one', async () => {
    const { ctx, host } = await world();
    for (const bytes of [
      new TextEncoder().encode('hello'),
      new TextEncoder().encode('%PDF-1.7 broken'),
    ])
      expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3, bytes }))).toEqual({
        ok: false,
        stale: false,
        status: 422,
        message: 'not a PDF',
      });
    expect(host.replaced).toEqual([]);
  });

  it('answers the room’s refusal by its name', async () => {
    const { ctx, host, lines } = await world();
    host.refuseStored = { status: 403, error: 'level_too_low' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).toEqual({
      ok: false,
      stale: false,
      status: 403,
      message: 'level_too_low',
    });
    expect(lines).toContain('pdf-stored-refused d name=level_too_low');
    host.refuseStored = { status: 422, error: '' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).toMatchObject({
      message: 'http_422',
    });
  });

  it('answers a store’s refusal by its name, and throws a failing store', async () => {
    const { ctx, host } = await world();
    host.refuseStore = { status: 403, error: 'usage_exceeded' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).toEqual({
      ok: false,
      stale: false,
      status: 403,
      message: 'usage_exceeded',
    });
    host.refuseStore = { status: 413, error: '' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).toMatchObject({
      message: 'http_413',
    });
    host.refuseStore = { status: 503, error: 'files_unavailable' };
    await expect(PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).rejects.toBeInstanceOf(ApiError);
    host.refuseStore = { status: 401, error: 'unauthorised' };
    await expect(PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).rejects.toBeInstanceOf(ApiError);
  });

  it('throws a room that fails, or a credential refused', async () => {
    const { ctx, host } = await world();
    host.refuseStored = { status: 503, error: 'room_unavailable' };
    await expect(PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).rejects.toBeInstanceOf(ApiError);
    host.refuseStored = { status: 401, error: 'unauthorised' };
    await expect(PDF.sendWhole(ctx, ref, send({ baseRev: 3 }))).rejects.toBeInstanceOf(ApiError);
  });

  // "--take file": LiveDoc's bake first replaces the stored file, so LiveDoc's side stays a previous version.
  it('keeps LiveDoc’s bake as a previous version when the file is taken over it', async () => {
    const { ctx, tab, host } = await world();
    highlight(tab);
    const bake = (await PDF.read(ctx, ref, '.pdf')).bytes;
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: null }))).toMatchObject({ ok: true });
    const bakeKey = await blobKeyOf(bake);
    expect(host.replaced.map((r) => [r.from, r.blob])).toEqual([
      [await blobKeyOf(FIRST), bakeKey],
      [bakeKey, await blobKeyOf(OTHER)],
    ]);
    expect(tab.pdf!.stored).toBe(await blobKeyOf(OTHER));
  });

  it('takes a file over an unchanged PDF in one replacement, and stops where the bake is refused', async () => {
    const { ctx, tab, host } = await world();
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: null }))).toMatchObject({ ok: true });
    expect(host.replaced).toHaveLength(1);
    highlight(tab);
    host.refuseStored = { status: 409, error: 'stored_file_changed' };
    expect(await PDF.sendWhole(ctx, ref, send({ baseRev: null }))).toEqual({
      ok: false,
      stale: true,
    });
  });
});

describe('adopting a `.pdf`', () => {
  const placement = { teamId: null, folderId: 'f1' };

  it('stores its bytes, then makes a document of one PDF tab naming them', async () => {
    const { ctx, host, created, lines } = await world();
    const adopted = await PDF.adopt(ctx, {
      fileName: 'Contract.pdf',
      name: 'Contract',
      bytes: OTHER,
      placement,
    });
    expect(adopted).toEqual({ ok: true, documentId: 'id1', tabId: 'id2' });
    const blob = await blobKeyOf(OTHER);
    expect(host.blobs.get(blob)).toEqual(OTHER);
    expect(created).toEqual([
      {
        id: 'id1',
        name: 'Contract',
        teamId: null,
        folderId: 'f1',
        source: 'cli',
        tabs: [
          { id: 'id2', name: 'Contract', kind: 'pdf', elements: [], blob, size: OTHER.byteLength },
        ],
      },
    ]);
    expect(lines).toContain(`pdf-adopted id1 bytes=${OTHER.byteLength}`);
  });

  it('answers a refusal in its words, and throws a failure', async () => {
    const { ctx, host, answer } = await world();
    const adopt = () => PDF.adopt(ctx, { fileName: 'C.pdf', name: 'C', bytes: OTHER, placement });
    host.refuseStore = { status: 403, error: 'usage_exceeded' };
    expect(await adopt()).toEqual({ ok: false, message: 'usage_exceeded' });
    host.refuseStore = { status: 413, error: '' };
    expect(await adopt()).toEqual({ ok: false, message: 'http_413' });
    host.refuseStore = { status: 503, error: 'files_unavailable' };
    await expect(adopt()).rejects.toBeInstanceOf(ApiError);
    host.refuseStore = null;
    answer.at = (path, method) =>
      method === 'POST' && path === '/documents'
        ? Response.json({ error: 'placement_invalid' }, { status: 400 })
        : undefined;
    expect(await adopt()).toEqual({ ok: false, message: 'placement_invalid' });
    answer.at = (path, method) =>
      method === 'POST' && path === '/documents' ? new Response('', { status: 409 }) : undefined;
    expect(await adopt()).toEqual({ ok: false, message: 'http_409' });
    answer.at = (path, method) =>
      method === 'POST' && path === '/documents' ? new Response('', { status: 500 }) : undefined;
    await expect(adopt()).rejects.toBeInstanceOf(ApiError);
  });
});
