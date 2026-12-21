import { beforeAll, describe, expect, it } from 'vitest';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { run } from '../main';
import { fakeIo, TOKEN } from '../testing/fake-io';
import { linkHost, type HostDoc } from '../testing/link-host';
import { holdBlob } from '../testing/pdf-host';

// `livedoc pdf import` (docs/specs/035-pdf-documents/agents.md "Importing"): a PDF here made a new PDF document, its
// bytes stored first (never again where held), refused by name before anything is made.

let PDF: Uint8Array<ArrayBuffer>;
beforeAll(async () => {
  PDF = await textPdf(1);
});

function setup(bytes: Record<string, Uint8Array>) {
  const docs: HostDoc[] = [];
  const host = linkHost(docs, []);
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    bytes,
    routes: [(request, url) => host.route(request, url)],
  });
  return { io, host, docs };
}

async function cli(io: ReturnType<typeof fakeIo>, ...args: string[]) {
  const code = await run(['pdf', 'import', ...args], io);
  return { code, out: io.out(), err: io.err() };
}

describe('livedoc pdf import', () => {
  it('stores the file and makes a PDF document named after it', async () => {
    const { io, host, docs } = setup({ '/work/Lease 2026.pdf': PDF });
    const { code, out } = await cli(io, 'Lease 2026.pdf');
    expect(code).toBe(0);
    const [made] = docs;
    expect(made!.name).toBe('Lease 2026');
    expect(made!.tabs[0]).toMatchObject({ kind: 'pdf', name: 'Lease 2026' });
    expect([...host.pdfs.blobs.values()]).toEqual([PDF]);
    expect(out).toBe(
      `+ pdf ${made!.id.slice(0, 8)} "Lease 2026" · 1 KB · https://docs.nu/document/${made!.id}\n`,
    );
    expect(host.asked.filter((a) => a.startsWith('PUT /files/'))).toHaveLength(1);
  });

  it('sends no bytes the store holds, and takes --name over the file’s', async () => {
    const { io, host, docs } = setup({ '/scans/a.pdf': PDF });
    await holdBlob(host.pdfs, PDF);
    expect((await cli(io, '/scans/a.pdf', '--name', 'Signed lease')).code).toBe(0);
    expect(docs[0]!.name).toBe('Signed lease');
    expect(host.asked.some((a) => a.startsWith('PUT /files/'))).toBe(false);
  });

  it('refuses bytes that are not a PDF, making nothing', async () => {
    const { io, host, docs } = setup({ '/work/notes.pdf': new TextEncoder().encode('hello') });
    const { code, err } = await cli(io, 'notes.pdf');
    expect(code).not.toBe(0);
    expect(err).toContain('Those bytes are not a PDF.');
    expect(docs).toEqual([]);
    expect(host.asked.some((a) => a.includes('/files/'))).toBe(false);
  });

  it('refuses a file past the cap before reading it, and a file that is not there', async () => {
    const big = { length: 100_000_001 } as unknown as Uint8Array;
    const { io } = setup({ '/work/huge.pdf': big });
    expect((await cli(io, 'huge.pdf')).err).toContain('larger than 100 MB');
    const missing = setup({});
    expect((await cli(missing.io, 'gone.pdf')).err).toContain('No file gone.pdf.');
  });

  it('names a refusal of the making it has no words of its own for', async () => {
    const { io, host, docs } = setup({ '/work/a.pdf': PDF });
    host.refuseCreate = { status: 409, error: 'document_exists' };
    const { code, err } = await cli(io, 'a.pdf');
    expect(code).not.toBe(0);
    expect(err).toContain('The api refused the PDF (document_exists).');
    expect(docs).toEqual([]);
  });

  it('names the api’s refusal of the bytes, making nothing', async () => {
    const { io, host, docs } = setup({ '/work/a.pdf': PDF });
    host.pdfs.refuseStore = { status: 503, error: 'files_unavailable' };
    const { code, err } = await cli(io, 'a.pdf');
    expect(code).not.toBe(0);
    expect(err).toContain('This server has no file storage.');
    expect(docs).toEqual([]);
  });
});
