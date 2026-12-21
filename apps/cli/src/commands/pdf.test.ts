import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { fakeIo, NOW, TOKEN, type Route } from '../testing/fake-io';

// The PDF document commands (docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): `livedoc pdf view`
// and `livedoc pdf preview`, the kind's own resource.

const DOC = 'aaaa1111-0000-4000-8000-000000000009';
const HOST = 'https://docs.nu';
const PNG = new Uint8Array(2048).fill(7);
const asked: string[] = [];

const host: Route = async (_r, url) => {
  const path = url.pathname;
  if (path === '/api/capabilities')
    return Response.json({ apiBase: `${HOST}/api`, authEnabled: true, documentFormat: 2 });
  if (path === '/api/teams') return Response.json({ teams: [] });
  if (path === '/api/documents')
    return Response.json({
      documents: [{ id: DOC, name: 'Supply contract', savedAt: NOW, ownerId: 'u' }],
    });
  if (path === `/api/documents/${DOC}`)
    return Response.json({
      document: {
        id: DOC,
        name: 'Supply contract',
        presentation: null,
        tabs: [{ id: 'deal', name: 'Deal', orderIndex: 0, kind: 'pdf' }],
      },
    });
  if (path === `/api/documents/${DOC}/pdf-documents/deal/view`) {
    asked.push(`${path}${url.search}`);
    return new Response(`pdf "Supply contract" · ${url.searchParams.get('view')}`);
  }
  if (path === `/api/documents/${DOC}/pdf-documents/deal/preview`) {
    asked.push(`${path}${url.search}`);
    const page = url.searchParams.get('page');
    if (page === '9') return Response.json({ error: 'page_not_found', pages: 2 }, { status: 404 });
    if (page === '8') return Response.json({ error: 'pdf_protected' }, { status: 422 });
    if (page === '7') return new Response('down', { status: 502 });
    if (page === '6') return Response.json({ error: 'page_not_found', pages: 1 }, { status: 404 });
    return new Response(PNG, { headers: { 'Content-Type': 'image/png', 'X-Page-Count': '2' } });
  }
  return undefined;
};

async function cli(argv: string[]) {
  const io = fakeIo({ env: { LIVEDOC_TOKEN: TOKEN }, routes: [host] });
  const code = await run(argv, io);
  return { code, io, out: io.out(), err: io.err() };
}

describe('livedoc pdf view', () => {
  it('prints the overview, or the view asked with its options', async () => {
    const overview = await cli(['pdf', 'view', DOC]);
    expect([overview.code, overview.out]).toEqual([0, 'pdf "Supply contract" · overview\n']);
    await cli(['pdf', 'view', DOC, 'find', '--q', 'fee', '--pages', '2-3', '--budget', '90']);
    expect(asked.at(-1)).toBe(
      `/api/documents/${DOC}/pdf-documents/deal/view?view=find&door=cli&pages=2-3&q=fee&budget=90`,
    );
  });
});

describe('livedoc pdf preview', () => {
  it('writes the page as a PNG under the document’s name, or --to', async () => {
    const first = await cli(['pdf', 'preview', DOC]);
    expect([first.code, first.out]).toEqual([0, 'Supply-contract-page-1.png  2 KB  page 1 of 2\n']);
    expect(first.io.byteMap.get('Supply-contract-page-1.png')).toEqual(PNG);
    const second = await cli(['pdf', 'preview', DOC, '2', '--width', '600', '--to', 'p2.png']);
    expect(second.out).toBe('p2.png  2 KB  page 2 of 2\n');
    expect(asked.at(-1)).toBe(`/api/documents/${DOC}/pdf-documents/deal/preview?page=2&width=600`);
  });

  it('says why the api refused it, in words', async () => {
    expect((await cli(['pdf', 'preview', DOC, '9'])).err).toContain(
      'The PDF has 2 pages; page 9 is none of them.',
    );
    expect((await cli(['pdf', 'preview', DOC, '6'])).err).toContain('The PDF has 1 page; page 6');
    expect((await cli(['pdf', 'preview', DOC, '8'])).err).toContain('protected with a password');
    expect((await cli(['pdf', 'preview', DOC, '7'])).err).toContain('(http_502)');
  });
});

describe('a preview’s file name', () => {
  it('is the document’s name without what a file name cannot hold, or pdf where nothing is left', async () => {
    const { fileNameOf } = await import('./pdf-preview');
    expect(fileNameOf('Q3: report / final', 2)).toBe('Q3-report-final-page-2.png');
    expect(fileNameOf('???', 1)).toBe('pdf-page-1.png');
    expect(fileNameOf('Q3 report', null)).toBe('Q3-report.pdf');
  });
});
