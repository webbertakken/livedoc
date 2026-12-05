import { beforeAll, describe, expect, it } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { protectedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { run } from '../main';
import { SyncRecord } from '../link/sync-record';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, pdfDoc, type HostDoc, type LinkHost } from '../testing/link-host';
import { highlight, holdBlob } from '../testing/pdf-host';

// `sync` and PDF documents (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync"; native-files.md
// "A PDF document"): written as `<name>.pdf`, the bake made here; adopted from a `.pdf`; a file changed here made
// the stored file, reason `sync`; both changed a conflict until `--take` settles it.

const folders = [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }];
const TOML = '[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n';
const PDF_PATH = '/work/docs/Contract.pdf';
const RECORD = '/work/.livedoc/main/d-pdf.json';

let FIRST: Uint8Array<ArrayBuffer>;
let OTHER: Uint8Array<ArrayBuffer>;
let LOCKED: Uint8Array<ArrayBuffer>;
beforeAll(async () => {
  FIRST = await textPdf(1);
  OTHER = await textPdf(2);
  LOCKED = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
});

async function setup(stored = FIRST, bytes: Record<string, Uint8Array> = {}) {
  const docs: HostDoc[] = [];
  const host = linkHost(docs, folders);
  const key = await holdBlob(host.pdfs, stored);
  docs.push(pdfDoc('d-pdf', 'Contract', key, { folderId: 'games' }));
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [(request, url) => host.route(request, url)],
    files: { '/work/livedoc.toml': TOML },
    bytes,
  });
  return { host, io, key };
}

async function sync(io: FakeIo, ...args: string[]) {
  const before = io.out().length;
  const code = await run(['sync', ...args], io);
  return { code, out: io.out().slice(before).split('\n').filter(Boolean) };
}

const tab = (host: LinkHost) => host.doc('d-pdf').tabs[0]!;
const bytesAt = (io: FakeIo, path = PDF_PATH) => io.byteMap.get(path);
const recordOf = (io: FakeIo) => JSON.parse(io.fileMap.get(RECORD)!.data) as SyncRecord;

describe('sync and PDF documents', () => {
  it('writes a PDF document as its stored file while nothing changed, with its record', async () => {
    const { io } = await setup();
    const { out, code } = await sync(io);
    expect(code).toBe(0);
    expect(out[0]).toBe('+ docs/Contract.pdf  "Contract" · rev 1');
    expect(bytesAt(io)).toEqual(FIRST);
    expect(recordOf(io)).toEqual({
      path: 'Contract.pdf',
      document: 'd-pdf',
      tab: 'd-pdf-p',
      rev: 1,
      hash: await SyncRecord.hashOf(FIRST),
    });
  });

  it('rewrites it as the bake once it is marked, the same bytes at the same revision', async () => {
    const { io, host } = await setup();
    await sync(io);
    highlight(tab(host));
    expect((await sync(io)).out[0]).toBe('~ docs/Contract.pdf  "Contract" · rev 1→2');
    const baked = bytesAt(io)!;
    expect(baked).not.toEqual(FIRST);
    expect((await sync(io)).out).not.toContain('~ docs/Contract.pdf  "Contract" · rev 1→2');
    expect(bytesAt(io)).toEqual(baked);
  });

  it('says what a file it could not bake lacks', async () => {
    const { io, host } = await setup(LOCKED);
    highlight(tab(host));
    expect((await sync(io)).out[0]).toBe(
      '+ docs/Contract.pdf  "Contract" · rev 2 · 1 change in LiveDoc not in this file',
    );
    expect(bytesAt(io)).toEqual(LOCKED);
  });

  it('makes a file changed here the stored file, reason sync, and writes it back', async () => {
    const { io, host, key } = await setup();
    await sync(io);
    io.byteMap.set(PDF_PATH, OTHER);
    const { out } = await sync(io);
    expect(out[0]).toBe('~ docs/Contract.pdf  "Contract" · from the file · rev 1→2');
    const other = await blobKeyOf(OTHER);
    expect(host.pdfs.replaced).toEqual([
      { tabId: 'd-pdf-p', reason: 'sync', from: key, blob: other },
    ]);
    expect(tab(host).pdf!.stored).toBe(other);
    expect(recordOf(io)).toMatchObject({ rev: 2, hash: await SyncRecord.hashOf(OTHER) });
  });

  it('never sends a file that lacks changes LiveDoc holds', async () => {
    const { io, host } = await setup(LOCKED);
    highlight(tab(host));
    await sync(io);
    io.byteMap.set(PDF_PATH, OTHER);
    expect((await sync(io)).out[0]).toBe(
      '? docs/Contract.pdf: not sent: 1 change in LiveDoc is not in this file; kept, never written over',
    );
    expect(host.pdfs.replaced).toEqual([]);
  });

  it('says the room’s refusal of a file it would not take from this token', async () => {
    const { io, host } = await setup();
    await sync(io);
    io.byteMap.set(PDF_PATH, OTHER);
    host.pdfs.refuseStored = { status: 403, error: 'level_too_low' };
    expect((await sync(io)).out[0]).toBe(
      '? docs/Contract.pdf: not sent: level_too_low; kept, never written over',
    );
  });

  it('keeps a file changed on both sides as a conflict, until a side is taken', async () => {
    const { io, host, key } = await setup();
    await sync(io);
    io.byteMap.set(PDF_PATH, OTHER);
    highlight(tab(host));
    const both = await sync(io);
    expect(both.out[0]).toBe(
      '! docs/Contract.pdf: changed here and in LiveDoc; nothing sent or written. Keep one whole: livedoc sync --take file docs/Contract.pdf, or --take livedoc docs/Contract.pdf',
    );
    expect(bytesAt(io)).toEqual(OTHER);
    const taken = await sync(io, '--take', 'file', 'docs/Contract.pdf');
    expect(taken.out[0]).toBe('~ docs/Contract.pdf  "Contract" · from the file · rev 1→4');
    // LiveDoc's bake replaced the stored file first, so it stays a previous version.
    const [kept, file] = host.pdfs.replaced;
    expect([kept!.from, file!.blob]).toEqual([key, await blobKeyOf(OTHER)]);
    expect(file!.from).toBe(kept!.blob);
  });

  it('writes LiveDoc’s bake over a file changed on both sides with --take livedoc', async () => {
    const { io, host } = await setup();
    await sync(io);
    io.byteMap.set(PDF_PATH, OTHER);
    highlight(tab(host));
    const taken = await sync(io, '--take', 'livedoc', 'docs/Contract.pdf');
    expect(taken.out[0]).toBe(
      '~ docs/Contract.pdf  "Contract" · LiveDoc\'s version over the file · rev 1→2',
    );
    expect(bytesAt(io)).not.toEqual(OTHER);
    expect(host.pdfs.replaced).toEqual([]);
  });

  it('keeps a file at its path that is not LiveDoc’s, with no record, as a conflict', async () => {
    const { io, host } = await setup(FIRST, { [PDF_PATH]: OTHER });
    expect((await sync(io)).out[0]).toBe(
      '! docs/Contract.pdf: changed here and in LiveDoc; nothing sent or written. Keep one whole: livedoc sync --take file docs/Contract.pdf, or --take livedoc docs/Contract.pdf',
    );
    expect(host.pdfs.replaced).toEqual([]);
  });

  it('adopts a .pdf whose bytes are a PDF as a PDF document, and leaves one that is not', async () => {
    const { io, host } = await setup(FIRST, {
      '/work/docs/Offer.pdf': OTHER,
      '/work/docs/Fake.pdf': new TextEncoder().encode('not a PDF'),
    });
    const { out } = await sync(io);
    expect(out).toContain('+ docs/Offer.pdf  "Offer" · adopted as a PDF document');
    expect(out).toContain(
      '? 1 file not adopted: pages and file documents are not adopted by this version',
    );
    const offer = host.docs.find((d) => d.name === 'Offer')!;
    expect(offer.folderId).toBe('games');
    expect(offer.tabs[0]!.pdf!.stored).toBe(await blobKeyOf(OTHER));
    expect(bytesAt(io, '/work/docs/Offer.pdf')).toEqual(OTHER);
  });
});
