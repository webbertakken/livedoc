import { describe, expect, it, vi } from 'vitest';
// The resvg WASM renderer cannot load in plain node (see tools.test.ts); read_pdf never renders.
vi.mock('./image-result', () => ({
  imageResult: () => ({ content: [] }),
  drawTextDocumentPages: () => null,
}));

import { connectTestClient } from './mcp-test-client';

// read_pdf end to end through a real SDK client (docs/specs/015-api/mcp-server.md §4.9h;
// docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands"): a refusal is a tool error in words.
const LIVE_DOC = {
  id: 'd1',
  name: 'Contract',
  tabs: [
    { id: 'c1', name: 'Canvas', orderIndex: 0 },
    { id: 'p2', name: 'Annex', orderIndex: 2, kind: 'pdf' },
    { id: 'p1', name: 'Deal', orderIndex: 1, kind: 'pdf' },
  ],
};

function api(opts: { document?: unknown; refuse?: { status: number; body: unknown } } = {}) {
  const seen: string[] = [];
  const handler = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = `${url.pathname.replace(/^\/api/, '')}${url.search}`;
    if (path.endsWith('/events')) return new Response(null, { status: 204 });
    seen.push(path);
    if (url.pathname.endsWith('/preview'))
      return url.searchParams.get('page') === '9'
        ? Response.json({ error: 'page_not_found', pages: 2 }, { status: 404 })
        : new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'X-Page-Count': '2' } });
    if (url.pathname.endsWith('/view'))
      return opts.refuse
        ? Response.json(opts.refuse.body, { status: opts.refuse.status })
        : new Response('pdf "Contract" · 2 pages');
    return Response.json({ document: opts.document ?? LIVE_DOC });
  };
  return { handler, seen };
}

type Result = {
  isError?: boolean;
  content: { text: string }[];
  structuredContent?: Record<string, unknown>;
};

async function call(handler: (r: Request) => Promise<Response>, args: Record<string, unknown>) {
  const client = await connectTestClient(handler);
  return (await client.callTool({ name: 'read_pdf', arguments: args })) as Result;
}

describe('read_pdf', () => {
  it('reads the first PDF tab’s overview at its own door', async () => {
    const { handler, seen } = api();
    const read = await call(handler, { documentId: 'd1' });
    expect(read.structuredContent).toMatchObject({
      documentId: 'd1',
      tabId: 'p1',
      view: 'overview',
      text: 'pdf "Contract" · 2 pages',
    });
    expect(seen.at(-1)).toBe('/documents/d1/pdf-documents/p1/view?view=overview&door=mcp');
  });

  it('reads a tab by name, a view, its pages, a query and a budget', async () => {
    const { handler, seen } = api();
    await call(handler, {
      documentId: 'd1',
      tabId: 'annex',
      view: 'find',
      pages: '2-3',
      q: 'fee',
      budget: 80,
    });
    expect(seen.at(-1)).toBe(
      '/documents/d1/pdf-documents/p2/view?view=find&door=mcp&pages=2-3&q=fee&budget=80',
    );
  });

  it('refuses a tab that is no PDF, naming the ones there are, and a document with none', async () => {
    const named = await call(api().handler, { documentId: 'd1', tabId: 'Canvas' });
    expect(named.isError).toBe(true);
    expect(named.content[0]!.text).toBe(
      'Contract holds no PDF tab "Canvas". PDF tabs: "Deal" (p1), "Annex" (p2).',
    );
    const bare = api({
      document: { id: 'd1', name: 'Board', tabs: [{ id: 'c1', name: 'C', orderIndex: 0 }] },
    });
    expect((await call(bare.handler, { documentId: 'd1' })).content[0]!.text).toBe(
      'Board holds no PDF. read_document reads its tabs.',
    );
  });

  it('answers the api’s refusal in words, with its name', async () => {
    const { handler } = api({ refuse: { status: 422, body: { error: 'pdf_protected' } } });
    const read = await call(handler, { documentId: 'd1' });
    expect(read.isError).toBe(true);
    expect(read.content[0]!.text).toBe(
      'The PDF is protected with a password; it cannot be read without it. (pdf_protected)',
    );
  });
});

describe('preview_pdf_page', () => {
  type Seen = {
    isError?: boolean;
    content: { type: string; text?: string; data?: string; mimeType?: string }[];
  };
  const see = async (handler: (r: Request) => Promise<Response>, args: Record<string, unknown>) =>
    (await (
      await connectTestClient(handler)
    ).callTool({ name: 'preview_pdf_page', arguments: args })) as Seen & Result;

  it('attaches the page’s picture after the page and the count', async () => {
    const { handler, seen } = api();
    const shown = await see(handler, { documentId: 'd1', page: 2, width: 600 });
    expect(shown.structuredContent).toMatchObject({
      documentId: 'd1',
      tabId: 'p1',
      page: 2,
      pages: 2,
    });
    expect(shown.content.at(-1)).toEqual({
      type: 'image',
      data: 'iVBORw==',
      mimeType: 'image/png',
    });
    expect(seen.at(-1)).toBe('/documents/d1/pdf-documents/p1/preview?page=2&width=600');
    await see(handler, { documentId: 'd1' });
    expect(seen.at(-1)).toBe('/documents/d1/pdf-documents/p1/preview?page=1');
  });

  it('says a page past the file, and a document with no PDF, as tool errors', async () => {
    const past = await see(api().handler, { documentId: 'd1', page: 9 });
    expect(past.isError).toBe(true);
    expect(past.content[0]!.text).toBe(
      'The PDF has 2 pages; page 9 is none of them. (page_not_found)',
    );
    const bare = api({ document: { id: 'd1', name: 'Board', tabs: [] } });
    expect((await see(bare.handler, { documentId: 'd1' })).content[0]!.text).toBe(
      'Board holds no PDF. read_document reads its tabs.',
    );
  });
});

// agents.md "Verbs, tools and commands": download_pdf is a link, never the file.
describe('download_pdf', () => {
  it('answers the editor’s link and the name File › Download gives the file', async () => {
    const { handler } = api();
    const client = await connectTestClient(handler);
    const answered = (await client.callTool({
      name: 'download_pdf',
      arguments: { documentId: 'd1', tabId: 'annex' },
    })) as Result;
    expect(answered.structuredContent).toEqual({
      documentId: 'd1',
      tabId: 'p2',
      fileName: 'Contract.pdf',
      url: expect.stringContaining('/document/d1'),
    });
  });
});

// agents.md "Importing": the bytes as base64, stored first, then one PDF document naming them.
describe('import_pdf', () => {
  const PDF = '%PDF-1.7\n%%EOF\n';
  function store(opts: { refuse?: { status: number; error: string } } = {}) {
    const seen: { method: string; path: string; body?: unknown }[] = [];
    const handler = async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api/, '');
      if (path.endsWith('/events')) return new Response(null, { status: 204 });
      const body =
        request.method === 'POST' && path === '/documents' ? await request.json() : undefined;
      seen.push({ method: request.method, path, body });
      if (path.startsWith('/files/') && request.method === 'GET')
        return Response.json({ held: false });
      if (opts.refuse && request.method === 'PUT')
        return Response.json({ error: opts.refuse.error }, { status: opts.refuse.status });
      return Response.json({ stored: true });
    };
    return { handler, seen };
  }
  const importPdf = async (handler: (r: Request) => Promise<Response>, args: object) =>
    (await (
      await connectTestClient(handler)
    ).callTool({ name: 'import_pdf', arguments: args as Record<string, unknown> })) as Result;

  it('stores the bytes, then makes one PDF document named after the file', async () => {
    const { handler, seen } = store();
    const made = await importPdf(handler, { data: btoa(PDF), fileName: 'Lease 2026.pdf' });
    expect(made.structuredContent).toMatchObject({ name: 'Lease 2026', bytes: PDF.length });
    expect(seen.map((s) => s.method)).toEqual(['GET', 'PUT', 'POST']);
    expect(seen[2]!.body).toMatchObject({
      name: 'Lease 2026',
      source: 'mcp',
      tabs: [{ kind: 'pdf', name: 'Lease 2026', size: PDF.length }],
    });
  });

  it('refuses what is not a PDF, past the cap, or not base64, sending nothing', async () => {
    const { handler, seen } = store();
    const notPdf = await importPdf(handler, { data: btoa('hello') });
    expect([notPdf.isError, notPdf.content[0]!.text]).toEqual([
      true,
      'Those bytes are not a PDF. (not_a_pdf)',
    ]);
    const large = await importPdf(handler, { data: 'A'.repeat(14 * 1024 * 1024) });
    expect(large.content[0]!.text).toContain('livedoc pdf import <file>. (file_too_large)');
    const garbled = await importPdf(handler, { data: '%%%' });
    expect(garbled.content[0]!.text).toBe('data is the PDF as base64. (invalid_value)');
    expect(seen).toEqual([]);
  });

  it('names the store’s refusal, making nothing', async () => {
    const { handler, seen } = store({ refuse: { status: 503, error: 'files_unavailable' } });
    const refused = await importPdf(handler, { data: btoa(PDF), name: 'Lease' });
    expect(refused.content[0]!.text).toBe('This server has no file storage. (files_unavailable)');
    expect(seen.some((s) => s.method === 'POST')).toBe(false);
  });
});

// agents.md "How a changeset is written": one changeset on the PDF tab; a refusal names its line and each occurrence.
describe('edit_pdf', () => {
  function editing(answer: (request: Request) => Promise<Response>) {
    const sent: { path: string; body: unknown }[] = [];
    const handler = async (request: Request): Promise<Response> => {
      const url = new URL(request.url);
      const path = `${url.pathname.replace(/^\/api/, '')}${url.search}`;
      if (path.endsWith('/events')) return new Response(null, { status: 204 });
      if (url.pathname.endsWith('/changesets')) {
        sent.push({ path, body: await request.clone().json() });
        return answer(request);
      }
      return Response.json({ document: LIVE_DOC });
    };
    return { handler, sent };
  }
  const edit = async (handler: (r: Request) => Promise<Response>, args: Record<string, unknown>) =>
    (await (
      await connectTestClient(handler)
    ).callTool({
      name: 'edit_pdf',
      arguments: args,
    })) as Result;

  it('sends the operations to the first PDF tab, answering its results and changeset', async () => {
    const { handler, sent } = editing(async () =>
      Response.json({
        dryRun: false,
        changeset: {
          id: 'pc_0000000001',
          tabId: 'p1',
          counts: { added: 1, changed: 0, removed: 0 },
        },
        results: ['highlighted m1 page 2 "fee"'],
        text: '',
      }),
    );
    const done = await edit(handler, { documentId: 'd1', ops: 'highlight "fee"', dryRun: true });
    expect(sent).toEqual([
      { path: '/documents/d1/tabs/p1/changesets?dryRun=1', body: { ops: 'highlight "fee"' } },
    ]);
    expect(done.structuredContent).toMatchObject({
      tabId: 'p1',
      results: ['highlighted m1 page 2 "fee"'],
      changeset: { id: 'pc_0000000001' },
    });
  });

  it('answers a refusal as a tool error naming its line and each occurrence', async () => {
    const { handler } = editing(async () =>
      Response.json(
        {
          error: 'text_ambiguous',
          line: 1,
          operation: 1,
          message: '"fee" is in the PDF 2 times',
          occurrences: [
            { page: 1, line: 'the fee' },
            { page: 3, line: 'a fee' },
          ],
        },
        { status: 422 },
      ),
    );
    const refused = await edit(handler, { documentId: 'd1', ops: 'highlight "fee"' });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toBe(
      'text_ambiguous line 1: "fee" is in the PDF 2 times (page 1: the fee; page 3: a fee)',
    );
    const whole = editing(async () =>
      Response.json({ error: 'room_unavailable', line: 0, message: 'later' }, { status: 503 }),
    );
    expect((await edit(whole.handler, { documentId: 'd1', ops: 'x' })).content[0]!.text).toBe(
      'room_unavailable: later',
    );
  });

  it('refuses a document without a PDF tab, naming none', async () => {
    const { handler } = api({ document: { id: 'd1', name: 'Bare', tabs: [] } });
    const refused = await edit(handler, { documentId: 'd1', ops: 'highlight "fee"' });
    expect(refused.isError).toBe(true);
  });
});
