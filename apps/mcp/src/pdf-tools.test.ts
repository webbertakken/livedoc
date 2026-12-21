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
