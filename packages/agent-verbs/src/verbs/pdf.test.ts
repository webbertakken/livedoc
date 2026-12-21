import { describe, expect, it } from 'vitest';
import { VerbRefusal } from '../define';
import { pdfTabIn, readPdfPreview, readPdfView } from '../pdf-documents/pdf-document-calls';
import { contextOf, DOC_A, fakeApi, library } from '../testing/fake-api';
import { pdfDownload, pdfEdit, pdfImport, pdfPreview, pdfTabOf, pdfView } from './pdf';

// docs/specs/035-pdf-documents/agents.md "Verbs, tools and commands", "What a view reads".

const TABS = {
  [`/documents/${DOC_A}`]: {
    document: {
      id: DOC_A,
      name: 'Auth flow',
      tabs: [
        { id: 'canvas-0000', name: 'Canvas', orderIndex: 0 },
        { id: 'annex-0000', name: 'Annex', orderIndex: 2, kind: 'pdf' },
        { id: 'deal-0000', name: 'Deal', orderIndex: 1, kind: 'pdf' },
      ],
    },
  },
};
const VIEW = `/documents/${DOC_A}/pdf-documents/deal-0000/view`;

const refusalOf = async (run: Promise<unknown>) => {
  const error = await run.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(VerbRefusal);
  return error as VerbRefusal;
};

describe('pdfTabIn', () => {
  const document = TABS[`/documents/${DOC_A}`].document;

  it('finds the first PDF tab, or the one named by id, name or id prefix', () => {
    expect(pdfTabIn(document, undefined)).toMatchObject({ tab: { id: 'deal-0000' } });
    expect(pdfTabIn(document, 'ANNEX')).toMatchObject({ tab: { id: 'annex-0000' } });
    expect(pdfTabIn(document, 'annex-0000')).toMatchObject({ tab: { id: 'annex-0000' } });
    expect(pdfTabIn(document, 'ann')).toMatchObject({ tab: { id: 'annex-0000' } });
  });

  it('says why not, with the PDF tabs there are', () => {
    expect(pdfTabIn(document, 'Canvas')).toMatchObject({
      ok: false,
      message: 'Auth flow holds no PDF tab "Canvas"',
    });
    expect(pdfTabIn({ name: 'Bare', tabs: [] }, undefined)).toEqual({
      ok: false,
      message: 'Bare holds no PDF',
      tabs: [],
    });
  });
});

describe('readPdfView', () => {
  it('asks the PDF tab’s own door with the view and its options', async () => {
    const api = fakeApi({ [VIEW]: { text: 'pdf "Contract"' } });
    expect(
      await readPdfView(api, DOC_A, 'deal-0000', {
        view: 'text',
        door: 'mcp',
        pages: '2-3',
        q: 'x',
        budget: 90,
      }),
    ).toEqual({ ok: true, text: 'pdf "Contract"' });
    expect(api.calls).toEqual([`${VIEW}?view=text&door=mcp&pages=2-3&q=x&budget=90`]);
  });

  it('answers a refusal by its name, in the api’s words or LiveDoc’s own', async () => {
    const refused = (status: number, body: string) => () => new Response(body, { status });
    const said = fakeApi({
      [VIEW]: refused(400, JSON.stringify({ error: 'invalid_value', message: 'pages…' })),
    });
    expect(await readPdfView(said, DOC_A, 'deal-0000', { view: 'text', door: 'cli' })).toEqual({
      ok: false,
      status: 400,
      code: 'invalid_value',
      message: 'pages…',
    });
    const named = fakeApi({ [VIEW]: refused(422, JSON.stringify({ error: 'pdf_protected' })) });
    expect(
      await readPdfView(named, DOC_A, 'deal-0000', { view: 'text', door: 'cli' }),
    ).toMatchObject({
      code: 'pdf_protected',
      message: 'The PDF is protected with a password; it cannot be read without it.',
    });
    const bare = fakeApi({ [VIEW]: refused(502, 'Bad gateway') });
    expect(
      await readPdfView(bare, DOC_A, 'deal-0000', { view: 'text', door: 'cli' }),
    ).toMatchObject({
      ok: false,
      status: 502,
    });
  });
});

describe('readPdfView when the network fails', () => {
  it('lets an error that is no refusal of the api through', async () => {
    const api = fakeApi({
      [VIEW]: () => {
        throw new TypeError('network down');
      },
    });
    await expect(
      readPdfView(api, DOC_A, 'deal-0000', { view: 'text', door: 'cli' }),
    ).rejects.toThrow();
  });
});

describe('pdf.view', () => {
  it('prints the overview of the first PDF tab by default, or the view asked', async () => {
    const api = fakeApi({ ...library, ...TABS, [VIEW]: { text: 'the view' } });
    const ctx = contextOf(api);
    expect(await pdfView.run!(ctx, { doc: 'Auth flow' })).toEqual({ text: 'the view' });
    await pdfView.run!(ctx, { doc: 'Auth flow', view: 'find', q: 'fee', pages: '1', budget: 50 });
    expect(api.calls.filter((call) => call.startsWith(VIEW))).toEqual([
      `${VIEW}?view=overview&door=cli`,
      `${VIEW}?view=find&door=cli&pages=1&q=fee&budget=50`,
    ]);
    expect(pdfView.text!({ text: 'the view' })).toEqual(['the view']);
  });

  it('refuses a document with no PDF, naming its PDF tabs', async () => {
    const ctx = contextOf(fakeApi({ ...library, ...TABS }));
    const refusal = await refusalOf(pdfTabOf(ctx, 'Auth flow', 'Canvas'));
    expect(refusal.code).toBe('not_a_pdf_document');
    expect(refusal.lines).toEqual(['tab "Deal" deal-000', 'tab "Annex" annex-00']);
  });

  it('refuses as the api refused, with a next step', async () => {
    const api = fakeApi({
      ...library,
      ...TABS,
      [VIEW]: () =>
        Response.json({ error: 'invalid_value', message: 'find needs q' }, { status: 400 }),
    });
    const refusal = await refusalOf(
      pdfView.run!(contextOf(api), { doc: 'Auth flow', view: 'find' }),
    );
    expect([refusal.status, refusal.code, refusal.message]).toEqual([
      400,
      'invalid_value',
      'find needs q',
    ]);
    expect(refusal.hint).toContain('--q');
    const tooLarge = fakeApi({
      ...library,
      ...TABS,
      [VIEW]: () => Response.json({ error: 'pdf_too_large_for_server' }, { status: 413 }),
    });
    expect((await refusalOf(pdfView.run!(contextOf(tooLarge), { doc: 'Auth flow' }))).hint).toBe(
      'livedoc pdf view <doc> overview',
    );
  });
});

describe('readPdfPreview', () => {
  const PREVIEW = `/documents/${DOC_A}/pdf-documents/deal-0000/preview`;

  it('answers the picture, its base64 and the page count', async () => {
    const api = fakeApi({
      [PREVIEW]: () =>
        new Response(new Uint8Array([1, 2, 3]), { headers: { 'X-Page-Count': '4' } }),
    });
    expect(await readPdfPreview(api, DOC_A, 'deal-0000', { page: 2, width: 300 })).toEqual({
      ok: true,
      png: new Uint8Array([1, 2, 3]),
      base64: 'AQID',
      pages: 4,
    });
    expect(api.calls).toEqual([`${PREVIEW}?page=2&width=300`]);
  });

  it('answers a refusal in words: a page past the file with the count, the api’s, or the status', async () => {
    const answer = (status: number, body: string) =>
      readPdfPreview(
        fakeApi({ [PREVIEW]: () => new Response(body, { status }) }),
        DOC_A,
        'deal-0000',
        {
          page: 5,
        },
      );
    expect(await answer(404, JSON.stringify({ error: 'page_not_found', pages: 1 }))).toEqual({
      ok: false,
      status: 404,
      code: 'page_not_found',
      message: 'The PDF has 1 page; page 5 is none of them.',
      pages: 1,
    });
    expect(
      await answer(400, JSON.stringify({ error: 'invalid_value', message: 'width…' })),
    ).toMatchObject({ message: 'width…' });
    expect(await answer(413, JSON.stringify({ error: 'pdf_too_large_for_server' }))).toMatchObject({
      message: 'The PDF is too large for the server to read.',
    });
    expect(await answer(422, JSON.stringify({ error: 'something_new' }))).toMatchObject({
      message: 'The api refused the preview (something_new).',
    });
    expect(await answer(502, 'Bad gateway')).toMatchObject({ code: 'http_502' });
    expect(await answer(404, JSON.stringify({ error: 'page_not_found', pages: 3 }))).toMatchObject({
      message: expect.stringContaining('3 pages'),
    });
  });
});

describe('pdf.preview, pdf.download and pdf.import', () => {
  it('print the lines the CLI gives them', () => {
    expect(pdfPreview.text!({ lines: ['p1.png  2 KB  page 1 of 2'] })).toEqual([
      'p1.png  2 KB  page 1 of 2',
    ]);
    expect(pdfDownload.text!({ lines: ['Deal.pdf  1 KB'] })).toEqual(['Deal.pdf  1 KB']);
    expect(pdfImport.text!({ lines: ['+ pdf 3f9c'] })).toEqual(['+ pdf 3f9c']);
  });
});

// agents.md "How a changeset is written": one changeset, all or nothing, a result line each, a refusal by its line.
describe('pdf.edit', () => {
  const CHANGESETS = `/documents/${DOC_A}/tabs/deal-0000/changesets`;
  const answering = (status: number, body: unknown, seen: unknown[] = []) =>
    fakeApi({
      ...library,
      ...TABS,
      [CHANGESETS]: async (r: Request) => {
        seen.push({ url: new URL(r.url).search, body: await r.json() });
        return typeof body === 'string'
          ? new Response(body, { status })
          : Response.json(body, { status });
      },
      [`${CHANGESETS}?dryRun=1`]: async (r: Request) => {
        seen.push({ url: new URL(r.url).search, body: await r.json() });
        return Response.json({
          dryRun: true,
          changeset: null,
          results: ['noted m page 1'],
          text: '',
        });
      },
    });
  const written = {
    dryRun: false,
    changeset: { id: 'pc_1', tabId: 'deal-0000', counts: { added: 1, changed: 0, removed: 0 } },
    results: ['highlighted m1 page 2 "fee"'],
    text: 'highlighted m1 page 2 "fee"',
  };

  it('sends the words as one operation, or a file’s lines, with its options', async () => {
    const seen: unknown[] = [];
    const ctx = contextOf(answering(200, written, seen), [], [], {
      readInput: async () => 'note page 1 72 72 "x"\n',
    });
    const out = await pdfEdit.run!(ctx, { doc: 'Auth flow', ops: ['highlight', '"fee"'] });
    expect(out).toEqual({
      dryRun: false,
      changeset: { id: 'pc_1', counts: written.changeset.counts },
      results: written.results,
    });
    await pdfEdit.run!(ctx, { doc: 'Auth flow', file: '-', summary: 'S', dryRun: true });
    expect(seen).toEqual([
      { url: '', body: { ops: 'highlight "fee"' } },
      { url: '?dryRun=1', body: { ops: 'note page 1 72 72 "x"\n', summary: 'S' } },
    ]);
  });

  it('prints the results and the changeset, a dry run, or nothing changed', () => {
    const text = pdfEdit.text!;
    expect(
      text({
        dryRun: false,
        changeset: { id: 'pc_1', counts: { added: 1, changed: 2, removed: 0 } },
        results: ['a'],
      }),
    ).toEqual([
      'a',
      '~ pdf changeset pc_1 · 1 added, 2 changed · revert: livedoc changeset revert <doc> pc_1',
    ]);
    expect(text({ dryRun: true, changeset: null, results: [] })).toEqual([
      'dry run, nothing written',
    ]);
    expect(text({ dryRun: false, changeset: null, results: [] })).toEqual(['nothing changed']);
    expect(
      pdfEdit.quiet!({
        dryRun: false,
        changeset: { id: 'pc_1', counts: { added: 0, changed: 0, removed: 0 } },
        results: [],
      }),
    ).toEqual(['pc_1']);
    expect(pdfEdit.quiet!({ dryRun: true, changeset: null, results: [] })).toEqual([]);
  });

  it('refuses no operation, and both words and a file', async () => {
    const ctx = contextOf(answering(200, written));
    for (const input of [{ doc: 'Auth flow' }, { doc: 'Auth flow', ops: ['x'], file: 'f' }])
      expect((await refusalOf(pdfEdit.run!(ctx, input))).code).toBe('invalid_operation');
  });

  it('names the refused line, each occurrence, and where to read', async () => {
    const twice = contextOf(
      answering(422, {
        error: 'text_ambiguous',
        line: 2,
        operation: 2,
        message: 'twice',
        occurrences: [
          { page: 1, line: 'the fee' },
          { page: 3, line: 'a fee' },
        ],
      }),
    );
    const refused = await refusalOf(pdfEdit.run!(twice, { doc: 'Auth flow', ops: ['x'] }));
    expect(refused).toMatchObject({
      status: 422,
      code: 'text_ambiguous',
      message: 'line 2: twice',
      lines: ['page 1: the fee', 'page 3: a fee'],
      hint: 'read it as it stands: livedoc pdf view <doc> find --q "<text>"',
    });
    const ref = contextOf(answering(422, { error: 'ref_not_found', line: 1, message: 'no' }));
    expect((await refusalOf(pdfEdit.run!(ref, { doc: 'Auth flow', ops: ['x'] }))).hint).toBe(
      'the refs: livedoc pdf view <doc> marks',
    );
    const whole = contextOf(answering(413, { error: 'pdf_too_large_for_server', line: 0 }));
    expect(await refusalOf(pdfEdit.run!(whole, { doc: 'Auth flow', ops: ['x'] }))).toMatchObject({
      message: 'The PDF is too large for the server to read.',
      hint: 'the operations: livedoc guide pdf',
    });
    const raw = contextOf(answering(400, 'plain'));
    expect(await refusalOf(pdfEdit.run!(raw, { doc: 'Auth flow', ops: ['x'] }))).toMatchObject({
      code: 'refused',
      message: 'api 400: plain',
    });
  });

  it('lets an error that is no refusal through', async () => {
    const ctx = contextOf(
      fakeApi({
        ...library,
        ...TABS,
        [CHANGESETS]: () => Promise.reject(new TypeError('offline')),
      }),
    );
    await expect(pdfEdit.run!(ctx, { doc: 'Auth flow', ops: ['x'] })).rejects.toThrow('offline');
  });
});
