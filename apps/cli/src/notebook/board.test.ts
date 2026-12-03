import { describe, expect, it } from 'vitest';
import { layerFingerprint, tabLayers, type Element, type Layer } from '@livedoc/document';
import { writePicturePages } from '@livedoc/pdf-documents/pictures';
import { boardKeyText, type BoardKey } from '@livedoc/remarkable';
import { fixture, NOTEBOOK_ID, rmdoc } from '@livedoc/remarkable/testing';
import { run } from '../main';
import { fakeIo, NOW, TOKEN, type Route } from '../testing/fake-io';

// `notebook import` of a board's PDF written on (docs/specs/020-import-export/remarkable-import.md "Notes on a board",
// "Notebook origin" board notes, "What the CLI prints", R10, R32 to R35), against an api of the board it lands on.

const HOST = 'https://docs.nu';
const DOC = 'aaaa1111-0000-4000-8000-000000000001';
const TAB = 'board-tab';
const MODIFIED = 1764403600000;
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="-120 500 1600 400">\n<rect x="-120" y="500" width="1600" height="400" fill="#ffffff"/>\n</svg>';

type Note = {
  notebookId: string;
  modifiedAt: number;
  tabId: string;
  layerId: string;
  fingerprint: string;
};
type StoredTab = { name: string; rev: number; layers?: Layer[]; elements: Element[] };

const person = (id: string): Element => ({
  id,
  type: 'shape',
  shape: 'square',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
});

// A small api: the board, its tab's layers, layer-scoped replaces, the notes record's PUT.
function host(o: { gone?: number; refuseWrite?: number; race?: boolean } = {}) {
  const tab: StoredTab = { name: 'Roadmap', rev: 3, elements: [person('mine')] };
  const doc = { name: 'Plans', notes: [] as Note[] };
  const writes: string[] = [];
  let layerIds = 0;
  const route: Route = async (r, url) => {
    const path = url.pathname.replace(/^\/api/, '');
    if (path === '/capabilities')
      return Response.json({ apiBase: `${HOST}/api`, authEnabled: true, documentFormat: 2 });
    if (path === '/teams') return Response.json({ teams: [] });
    if (path === '/documents' && r.method === 'GET')
      return Response.json({ documents: [{ id: DOC, name: 'Plans', savedAt: NOW, ownerId: 'u' }] });
    if (!path.startsWith(`/documents/${DOC}`)) return undefined;
    if (o.gone) return Response.json({ error: 'gone' }, { status: o.gone });
    if (path === `/documents/${DOC}` && r.method === 'GET')
      return Response.json({
        document: {
          id: DOC,
          name: doc.name,
          presentation: null,
          tabs: [{ id: TAB, name: tab.name, orderIndex: 0 }],
          // A board no notebook wrote on has none.
          notebookNotes: doc.notes.length > 0 ? doc.notes : null,
        },
      });
    if (path === `/documents/${DOC}` && r.method === 'PUT') {
      const body = (await r.json()) as { notebookNotes: Note[] };
      writes.push(`PUT notes ${body.notebookNotes.length}`);
      doc.notes = body.notebookNotes;
      return Response.json({ document: {} });
    }
    if (path === `/documents/${DOC}/tabs/${TAB}/render.svg`) return new Response(SVG);
    if (path === `/documents/${DOC}/tabs/${TAB}` && r.method === 'GET')
      return Response.json({ tab: { id: TAB, ...structuredClone(tab) } });
    if (path === `/documents/${DOC}/tabs/${TAB}/changesets` && r.method === 'POST') {
      const body = (await r.json()) as {
        replace: { elements: Element[]; layer: string };
        base?: { rev: number };
      };
      writes.push(`replace ${body.replace.layer} base ${body.base?.rev ?? 'none'}`);
      if (o.refuseWrite) return Response.json({ error: 'no' }, { status: o.refuseWrite });
      if (o.race) return Response.json({ error: 'conflict' }, { status: 409 });
      const stack = tabLayers(tab.layers);
      let layer = stack.findLast((l) => l.name === body.replace.layer);
      if (!layer) {
        layer = { id: `layer-${++layerIds}`, name: body.replace.layer };
        stack.push(layer);
      }
      const id = layer.id;
      tab.layers = stack;
      tab.elements = [
        ...tab.elements.filter((e) => (e.layerId ?? stack[0]!.id) !== id),
        ...body.replace.elements.map((e) => ({ ...e, layerId: id })),
      ];
      tab.rev += 1;
      return Response.json({ changeset: { rev: tab.rev } });
    }
    return undefined;
  };
  return { tab, doc, writes, route };
}

type Api = ReturnType<typeof host>;

async function cli(api: Api, argv: string[], files: Record<string, Uint8Array> = {}) {
  const io = fakeIo({ env: { LIVEDOC_TOKEN: TOKEN }, routes: [api.route], bytes: files });
  const code = await run(argv, io);
  const out = io.out();
  return { code, io, out, err: io.err(), json: () => JSON.parse(out) as Record<string, unknown> };
}

/** The PDF `notebook send` writes for the board. */
async function sent(api: Api): Promise<Uint8Array> {
  const done = await cli(api, ['notebook', 'send', DOC, '--to', 'board.pdf']);
  expect(done.code).toBe(0);
  return done.io.byteMap.get('/work/board.pdf')!;
}

/** The notebook the tablet makes of a PDF written on: the PDF, and a page showing its page. */
const written = (
  pdf: Uint8Array,
  o: { page?: Uint8Array; lastModified?: number; added?: boolean } = {},
) =>
  rmdoc({
    content: {
      fileType: 'pdf',
      cPages: {
        pages: [
          { id: 'p-board', idx: { value: 'a' }, redir: { value: 0 } },
          ...(o.added ? [{ id: 'p-added', idx: { value: 'b' } }] : []),
        ],
      },
    },
    metadata: {
      visibleName: 'board',
      type: 'DocumentType',
      createdTime: '1764400000000',
      lastModified: String(o.lastModified ?? MODIFIED),
    },
    pages: [{ id: 'p-board', bytes: o.page ?? fixture('Normal_AB.rm') }],
    extra: [{ name: `${NOTEBOOK_ID}.pdf`, data: pdf }],
  });

const importing = (...flags: string[]) => ['notebook', 'import', 'notes.rmdoc', '--json', ...flags];
const notesOf = (api: Api, name = 'reMarkable notes') => {
  const layer = tabLayers(api.tab.layers).findLast((l) => l.name === name)!;
  return api.tab.elements.filter((e) => e.layerId === layer.id);
};

describe('notebook import of a board written on', () => {
  it('lands the notes on the board’s tab, where they were written, as a layer on top', async () => {
    const api = host();
    const file = written(await sent(api), { added: true });
    const done = await cli(api, importing(), { '/work/notes.rmdoc': file });
    expect(done.code).toBe(0);
    const answer = done.json();
    expect(Object.keys(answer)).toEqual([
      'target',
      'action',
      'dryRun',
      'documentId',
      'url',
      'name',
      'notebookId',
      'notebookModifiedAt',
      'layer',
      'tabs',
      'report',
    ]);
    expect(answer).toMatchObject({
      target: 'board',
      action: 'created',
      dryRun: false,
      documentId: DOC,
      url: `${HOST}/document/${DOC}`,
      name: 'Plans',
      notebookId: NOTEBOOK_ID,
      notebookModifiedAt: MODIFIED,
      layer: 'reMarkable notes',
      tabs: [{ pageId: 'p-board', tabId: TAB, name: 'Roadmap', action: 'created', rev: 4 }],
      report: {
        pages: 2,
        pageErrors: [],
        skipped: [{ rule: 'Pages added on the tablet were left out', count: 1 }],
      },
    });
    // The person's element stays; the notes sit on the new layer on top.
    expect(api.tab.elements[0]!.id).toBe('mine');
    expect(tabLayers(api.tab.layers).map((l) => l.name)).toEqual(['Layer 1', 'reMarkable notes']);
    // The page's typed text at (234, 184) in tablet units, on the rectangle the PDF named: 1600 canvas px for the
    // page's 1404 units, from (-120, -366.67).
    const [text] = notesOf(api) as (Element & { x: number; y: number })[];
    const scale = 1600 / 1404;
    expect(text!.x).toBeCloseTo(-120 + 234 * scale, 2);
    expect(text!.y).toBeCloseTo(-366.67 + 184 * scale, 2);
    // The record of what it left.
    expect(api.doc.notes).toEqual([
      {
        notebookId: NOTEBOOK_ID,
        modifiedAt: MODIFIED,
        tabId: TAB,
        layerId: 'layer-1',
        fingerprint: layerFingerprint(notesOf(api)),
      },
    ]);
    expect(api.writes).toEqual(['replace reMarkable notes base 3', 'PUT notes 1']);
  });

  it('writes nothing for a notebook unchanged since, and replaces the notes of a newer one', async () => {
    const api = host();
    const pdf = await sent(api);
    await cli(api, importing(), { '/work/notes.rmdoc': written(pdf) });
    api.writes.length = 0;
    const again = await cli(api, importing(), { '/work/notes.rmdoc': written(pdf) });
    expect(again.json()).toMatchObject({
      action: 'unchanged',
      tabs: [{ action: 'unchanged', rev: 4 }],
    });
    expect(api.writes).toEqual([]);
    const newer = written(pdf, { page: fixture('Lines_v2.rm'), lastModified: MODIFIED + 1 });
    const replaced = await cli(api, importing(), { '/work/notes.rmdoc': newer });
    expect(replaced.json()).toMatchObject({ action: 'replaced', tabs: [{ rev: 5 }] });
    expect(notesOf(api).every((e) => e.type === 'freehand')).toBe(true);
    expect(api.doc.notes).toHaveLength(1);
    expect(api.doc.notes[0]!.modifiedAt).toBe(MODIFIED + 1);
  });

  it('refuses notes edited in LiveDoc since, exit 5, unless --replace-edited or --as-new', async () => {
    const api = host();
    const pdf = await sent(api);
    await cli(api, importing(), { '/work/notes.rmdoc': written(pdf) });
    // A person moves a note.
    const notes = notesOf(api);
    (notes[0] as Element & { x: number }).x += 10;
    api.writes.length = 0;
    const file = { '/work/notes.rmdoc': written(pdf, { lastModified: MODIFIED + 1 }) };
    const refused = await cli(api, importing(), file);
    expect(refused.code).toBe(5);
    expect(JSON.parse(refused.err)).toMatchObject({
      error: 'edited-since-import',
      message: 'Edited in LiveDoc since its last import: Roadmap.',
      candidates: [`${TAB} Roadmap`],
    });
    expect(api.writes).toEqual([]);
    const forced = await cli(api, importing('--replace-edited'), file);
    expect(forced.json()).toMatchObject({ action: 'replaced', layer: 'reMarkable notes' });
    expect(api.writes).toEqual(['replace reMarkable notes base none', 'PUT notes 1']);
    const beside = await cli(api, importing('--as-new'), file);
    expect(beside.json()).toMatchObject({ action: 'created', layer: 'reMarkable notes 2' });
    expect(api.doc.notes.map((n) => n.layerId)).toEqual(['layer-2']);
  });

  it('reads a notes layer the person deleted as edited since', async () => {
    const api = host();
    const pdf = await sent(api);
    await cli(api, importing(), { '/work/notes.rmdoc': written(pdf) });
    api.tab.layers = api.tab.layers!.filter((l) => l.name !== 'reMarkable notes');
    const refused = await cli(api, importing(), { '/work/notes.rmdoc': written(pdf) });
    expect(refused.code).toBe(5);
    const forced = await cli(api, importing('--replace-edited'), {
      '/work/notes.rmdoc': written(pdf),
    });
    expect(forced.json()).toMatchObject({ action: 'created', layer: 'reMarkable notes' });
  });

  it('replaces a "reMarkable notes" layer it has no record of, and keeps other notebooks’ records', async () => {
    const api = host();
    const pdf = await sent(api);
    api.tab.layers = [
      { id: 'layer:default', name: 'Layer 1' },
      { id: 'kept', name: 'reMarkable notes' },
    ];
    const other: Note = {
      notebookId: 'another',
      modifiedAt: 1,
      tabId: TAB,
      layerId: 'x',
      fingerprint: '0000000000000000',
    };
    api.doc.notes = [other];
    const done = await cli(api, importing('--name', 'Ignored', '--in', 'Nowhere'), {
      '/work/notes.rmdoc': written(pdf),
    });
    expect(done.json()).toMatchObject({ action: 'replaced', name: 'Plans' });
    expect(api.doc.notes.map((n) => n.notebookId)).toEqual(['another', NOTEBOOK_ID]);
  });

  it('says what it would do under --dry-run, writing nothing', async () => {
    const api = host();
    const done = await cli(api, importing('--dry-run'), {
      '/work/notes.rmdoc': written(await sent(api)),
    });
    expect(done.json()).toMatchObject({
      action: 'created',
      dryRun: true,
      tabs: [{ action: 'created', rev: null }],
    });
    expect(api.writes).toEqual([]);
  });

  it('reads a race with a person on the layer as edited since', async () => {
    const api = host({ race: true });
    const done = await cli(api, importing(), { '/work/notes.rmdoc': written(await sent(api)) });
    expect(done.code).toBe(5);
  });

  it('refuses a board that is gone or not the caller’s as board-not-found, exit 1', async () => {
    const pdf = await sent(host());
    for (const api of [host({ gone: 410 }), host({ gone: 403 }), host({ refuseWrite: 403 })]) {
      const done = await cli(api, importing(), { '/work/notes.rmdoc': written(pdf) });
      expect(done.code).toBe(1);
      expect(JSON.parse(done.err)).toMatchObject({
        error: 'board-not-found',
        message: "The board this PDF came from can't be found.",
      });
    }
    // A key naming a tab the board no longer has.
    const key: BoardKey = {
      v: 1,
      documentId: DOC,
      tabId: 'gone-tab',
      rect: { x: 0, y: 0, width: 1404, height: 1872 },
    };
    const done = await cli(host(), importing(), {
      '/work/notes.rmdoc': written(await pdfWith(key)),
    });
    expect(JSON.parse(done.err)).toMatchObject({ error: 'board-not-found' });
  });

  it('passes on the api’s other failures', async () => {
    const pdf = await sent(host());
    for (const status of [500]) {
      const failing = host({ refuseWrite: status });
      const done = await cli(failing, importing(), { '/work/notes.rmdoc': written(pdf) });
      expect(done.code).toBe(7);
      const reading = host({ gone: status });
      expect((await cli(reading, importing(), { '/work/notes.rmdoc': written(pdf) })).code).toBe(7);
    }
  });

  it('keeps refusing an annotated PDF without the key, or a book', async () => {
    const plain = await writePicturePages([
      { width: 1, height: 1, rgb: new Uint8Array(3), pageWidth: 10, pageHeight: 10 },
    ]);
    const odd = await pdfWith(null, 'not a key');
    for (const pdf of [plain.ok ? plain.bytes : new Uint8Array(), odd]) {
      const done = await cli(host(), importing(), { '/work/notes.rmdoc': written(pdf) });
      expect(done.code).toBe(1);
      expect(JSON.parse(done.err)).toMatchObject({ error: 'annotated-pdf' });
    }
    const book = rmdoc({ content: { fileType: 'epub' } });
    const done = await cli(host(), importing(), { '/work/notes.rmdoc': book });
    expect(JSON.parse(done.err)).toMatchObject({ error: 'annotated-pdf' });
  });

  it('refuses a notebook whose board page it cannot read, by that page’s rejection', async () => {
    const old = new TextEncoder().encode('reMarkable .lines file, version=5          ');
    const done = await cli(host(), importing(), {
      '/work/notes.rmdoc': written(await sent(host()), { page: old }),
    });
    expect(done.code).toBe(1);
    expect(JSON.parse(done.err)).toMatchObject({ error: 'page-too-old' });
  });
});

/** A PDF carrying `key`, or `text` as its key's entry. */
async function pdfWith(key: BoardKey | null, text?: string): Promise<Uint8Array> {
  const made = await writePicturePages(
    [{ width: 1, height: 1, rgb: new Uint8Array(3), pageWidth: 10, pageHeight: 10 }],
    { info: { LiveDocBoard: text ?? boardKeyText(key!) } },
  );
  if (!made.ok) throw new Error(made.refusal);
  return made.bytes;
}
