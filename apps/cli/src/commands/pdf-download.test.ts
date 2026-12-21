import { beforeAll, describe, expect, it } from 'vitest';
import { protectedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { run } from '../main';
import { fakeIo, TOKEN } from '../testing/fake-io';
import { linkHost, pdfDoc, type HostDoc } from '../testing/link-host';
import { highlight, holdBlob } from '../testing/pdf-host';

// `livedoc pdf download` (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): the bake made on this
// machine as a sync makes it, the stored file with --stored, and the stored file saying what it lacks where the
// bake cannot be made here.

let FIRST: Uint8Array<ArrayBuffer>;
let LOCKED: Uint8Array<ArrayBuffer>;
beforeAll(async () => {
  FIRST = await textPdf(1);
  LOCKED = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
});

async function setup(stored: Uint8Array<ArrayBuffer>, marks = 0) {
  const docs: HostDoc[] = [];
  const host = linkHost(docs, []);
  const key = await holdBlob(host.pdfs, stored);
  docs.push(pdfDoc('d-pdf', 'Supply contract', key));
  for (let n = 1; n <= marks; n += 1) highlight(host.doc('d-pdf').tabs[0]!, `m${n}`);
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [(request, url) => host.route(request, url)],
  });
  return Object.assign(io, { host });
}

async function download(io: ReturnType<typeof fakeIo>, ...args: string[]) {
  const code = await run(['pdf', 'download', 'd-pdf', ...args], io);
  return { code, out: io.out(), err: io.err() };
}

describe('livedoc pdf download', () => {
  it('writes the stored file while nothing changed, under the document’s name', async () => {
    const io = await setup(FIRST);
    const { code, out } = await download(io);
    expect([code, out, io.err()]).toEqual([0, 'Supply-contract.pdf  1 KB\n', '']);
    expect(io.byteMap.get('Supply-contract.pdf')).toEqual(FIRST);
  });

  it('writes the bake once it is marked, and the stored file as it came with --stored', async () => {
    const io = await setup(FIRST, 1);
    await download(io, '--to', 'marked.pdf');
    expect(io.byteMap.get('marked.pdf')).not.toEqual(FIRST);
    const { out } = await download(io, '--stored', '--to', 'original.pdf');
    expect(out).toContain('original.pdf  1 KB  the stored file\n');
    expect(io.byteMap.get('original.pdf')).toEqual(FIRST);
  });

  it('writes the stored file, saying what it lacks, where this machine cannot bake', async () => {
    const io = await setup(LOCKED, 1);
    const { out } = await download(io);
    expect(out).toMatch(
      /^Supply-contract\.pdf {2}\d+ KB\n {2}the stored file: 1 change in LiveDoc not in it\n$/,
    );
    expect(io.byteMap.get('Supply-contract.pdf')).toEqual(LOCKED);
  });

  it('counts the changes a file lacks, and says when the stored file is gone', async () => {
    const io = await setup(LOCKED, 2);
    expect((await download(io)).out).toContain('the stored file: 2 changes in LiveDoc not in it');
    io.host.pdfs.blobs.clear();
    const gone = await download(io, '--stored');
    expect(gone.code).not.toBe(0);
  });
});
