import { beforeAll, describe, expect, it } from 'vitest';
import { protectedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { run } from '../main';
import { fakeIo, TOKEN, type Route } from '../testing/fake-io';
import { linkHost, pdfDoc, type HostDoc } from '../testing/link-host';
import { highlight, holdBlob } from '../testing/pdf-host';

// `livedoc pdf view` and `pdf preview` past the server's cap (docs/specs/035-pdf-documents/agents.md "What a view
// reads"): the api's `pdf_too_large_for_server` read here instead, with the same engine and the same view or picture;
// any other answer stands.

let FIRST: Uint8Array<ArrayBuffer>;
let LOCKED: Uint8Array<ArrayBuffer>;
beforeAll(async () => {
  FIRST = await textPdf(1);
  LOCKED = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
});

// The api's view and preview doors: past its cap, unless it answers otherwise.
const viewDoor =
  (answer = { status: 413, error: 'pdf_too_large_for_server' }): Route =>
  async (_request, url) =>
    url.pathname.endsWith('/view') || url.pathname.endsWith('/preview')
      ? Response.json({ error: answer.error }, { status: answer.status })
      : undefined;

async function setup(stored: Uint8Array<ArrayBuffer>, door = viewDoor(), marks = 0) {
  const docs: HostDoc[] = [];
  const host = linkHost(docs, []);
  const key = await holdBlob(host.pdfs, stored);
  docs.push(pdfDoc('d-pdf', 'Supply contract', key));
  for (let n = 1; n <= marks; n += 1) highlight(host.doc('d-pdf').tabs[0]!, `m${n}`);
  return fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [door, (request, url) => host.route(request, url)],
  });
}

async function view(io: ReturnType<typeof fakeIo>, ...args: string[]) {
  const code = await run(['pdf', 'view', 'd-pdf', ...args], io);
  return { code, out: io.out(), err: io.err() };
}

describe('livedoc pdf view past the server’s cap', () => {
  it('reads the text here, saying so, as the api would give it', async () => {
    const io = await setup(FIRST);
    const { code, out, err } = await view(io, 'text');
    expect(code).toBe(0);
    expect(out).toMatch(/^pdf "Supply contract" · 1 page/);
    expect(out).toContain('## Page 1');
    expect(err).toContain('reading it on this machine');
  });

  it('reads the overview where no view is named', async () => {
    const { code, out } = await view(await setup(FIRST));
    expect(code).toBe(0);
    expect(out).toContain('signed 0 · scanned 0 (0 recognised)');
  });

  it('finds within a budget here, as the api finds', async () => {
    const io = await setup(FIRST);
    const { code, out } = await view(io, 'find', '--q', 'page', '--budget', '200');
    expect(code).toBe(0);
    expect(out).toContain('page 1:');
  });

  it('reads LiveDoc’s marks from the bake made here', async () => {
    const io = await setup(FIRST, viewDoor(), 1);
    const { code, out } = await view(io, 'marks');
    expect(code).toBe(0);
    expect(out).toContain('m1 Highlight · page 1 · "words"');
  });

  it('names a file it cannot open, and a view asked wrongly', async () => {
    const locked = await setup(LOCKED);
    const refused = await view(locked);
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain('protected with a password');
    const wrong = await setup(FIRST);
    expect((await view(wrong, 'text', '--pages', '9')).err).toContain('error:');
  });

  it('leaves any other refusal of the api as it is, reading nothing here', async () => {
    const io = await setup(FIRST, viewDoor({ status: 422, error: 'pdf_protected' }));
    const { code, err } = await view(io);
    expect(code).not.toBe(0);
    expect(err).not.toContain('this machine');
    expect(err).toContain('protected with a password');
  });
});

describe('livedoc pdf preview past the server’s cap', () => {
  const preview = async (io: ReturnType<typeof fakeIo>, ...args: string[]) => {
    const code = await run(['pdf', 'preview', 'd-pdf', ...args], io);
    return { code, out: io.out(), err: io.err() };
  };

  it('draws the page here, a PNG as wide as asked', async () => {
    const io = await setup(FIRST, viewDoor(), 1);
    const { code, out, err } = await preview(io, '1', '--width', '300', '--to', 'p.png');
    expect([code, err]).toEqual([0, expect.stringContaining('drawing the page on this machine')]);
    expect(out).toMatch(/^p\.png {2}\d+ KB {2}page 1 of 1\n$/);
    const png = io.byteMap.get('p.png')!;
    expect([...png.subarray(1, 4)]).toEqual([80, 78, 71]);
    expect(new DataView(png.buffer, png.byteOffset).getUint32(16)).toBe(300);
  });

  it('names a page past the file, and a file it cannot open', async () => {
    const past = await preview(await setup(FIRST), '3');
    expect(past.err).toContain('The PDF has 1 page; page 3 is none of them.');
    const two = await preview(await setup(await textPdf(2)), '3');
    expect(two.err).toContain('The PDF has 2 pages; page 3 is none of them.');
    const locked = await preview(await setup(LOCKED));
    expect(locked.err).toContain('protected with a password');
  });
});
