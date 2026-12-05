import { describe, expect, it } from 'vitest';
import { layerFingerprint, type Element } from '@livedoc/document';
import { fixture, rmdoc } from '@livedoc/remarkable/testing';
import { run } from '../main';
import { fakeIo, TOKEN, type Route } from '../testing/fake-io';

// `notebook import` end to end against an api of the documents it touches (docs/specs/020-import-export/
// remarkable-import.md "The CLI door", "Importing again", "What the CLI prints"; cli.md "Exit codes").

const HOST = 'https://docs.nu';
const NOTEBOOK = '2b6e4c1a-0000-4000-8000-000000000001';
const MODIFIED = 1764403600000;

type StoredTab = {
  id: string;
  name: string;
  rev: number;
  folder?: string;
  data: Record<string, unknown>;
};
type StoredDoc = {
  id: string;
  name: string;
  folderId: string | null;
  teamId?: string | null;
  tabs: StoredTab[];
  origin: { notebookId: string; modifiedAt: number; syncedAt: number; pages: unknown[] } | null;
  trashed: boolean;
};

// A small api: the documents, their tabs and revisions, changesets, renames, deletes and the origin's PUT.
function host() {
  const docs = new Map<string, StoredDoc>();
  const writes: string[] = [];
  const race = { tabId: null as string | null, fail: null as string | null };
  const route: Route = async (r, url) => {
    const path = url.pathname.replace(/^\/api/, '');
    const parts = path.split('/').filter(Boolean);
    if (path === '/capabilities')
      return Response.json({ apiBase: `${HOST}/api`, authEnabled: true, documentFormat: 2 });
    if (path === '/teams') return Response.json({ teams: [{ id: 't1', name: 'Studio' }] });
    if (path === '/teams/t1/library')
      return Response.json({
        documents: [],
        folders: [
          {
            id: 'f-studio',
            name: 'Studio notes',
            parentId: null,
            teamId: 't1',
            ownerId: 'u',
            createdAt: 1,
          },
        ],
      });
    if (race.fail && `${r.method} ${path}`.includes(race.fail))
      return Response.json({ error: 'boom' }, { status: 500 });
    if (path === '/folders')
      return Response.json({
        folders: [
          {
            id: 'f-notes',
            name: 'Notes',
            parentId: null,
            teamId: null,
            ownerId: 'u',
            createdAt: 1,
          },
        ],
      });
    if (path === '/documents' && r.method === 'GET') {
      const notebook = url.searchParams.get('notebook');
      if (notebook !== null)
        return Response.json({
          notebooks: [...docs.values()]
            .filter((d) => !d.trashed && d.origin?.notebookId === notebook)
            .map((d) => ({
              documentId: d.id,
              name: d.name,
              folderId: d.folderId,
              teamId: null,
              inTrash: false,
              notebookOrigin: d.origin,
            })),
        });
      return Response.json({ documents: [] });
    }
    if (path === '/documents' && r.method === 'POST') {
      const body = (await r.json()) as {
        id: string;
        name: string;
        folderId?: string | null;
        teamId?: string;
        tabs: { id: string; name: string }[];
        notebookOrigin: StoredDoc['origin'];
      };
      writes.push(`POST /documents ${body.tabs.length} tabs`);
      docs.set(body.id, {
        id: body.id,
        name: body.name,
        folderId: body.folderId ?? null,
        teamId: body.teamId ?? null,
        tabs: body.tabs.map((t) => ({ id: t.id, name: t.name, rev: 1, data: t })),
        origin: body.notebookOrigin && { ...body.notebookOrigin, syncedAt: 5 },
        trashed: false,
      });
      return Response.json({ document: {} }, { status: 201 });
    }
    const doc = docs.get(parts[1] ?? '');
    if (!doc) return undefined;
    if (parts.length === 2 && r.method === 'GET')
      return Response.json({
        document: {
          id: doc.id,
          name: doc.name,
          tabs: doc.tabs.map(({ id, name, folder }) => ({ id, name, folder })),
        },
      });
    if (parts.length === 2 && r.method === 'PUT') {
      const body = (await r.json()) as {
        name: string;
        tabs: { id: string }[];
        notebookOrigin: StoredDoc['origin'];
      };
      writes.push(`PUT ${body.tabs.map((t) => t.id).join(',')}`);
      doc.name = body.name;
      doc.tabs = body.tabs.map((t) => doc.tabs.find((s) => s.id === t.id)!);
      doc.origin = body.notebookOrigin && { ...body.notebookOrigin, syncedAt: 6 };
      return Response.json({ document: {} });
    }
    const tab = doc.tabs.find((t) => t.id === parts[3]);
    if (parts[4] === 'changesets') {
      const body = (await r.json()) as {
        replace: { name?: string };
        base?: { rev: number };
        strict?: boolean;
      };
      if (race.tabId === parts[3])
        return Response.json({ error: 'stale_tab', rev: 9 }, { status: 412 });
      if (tab && body.base && body.strict && body.base.rev !== tab.rev)
        return Response.json({ error: 'stale_tab', rev: tab.rev }, { status: 412 });
      writes.push(`changeset ${parts[3]}${body.base ? ` base ${body.base.rev}` : ''}`);
      if (tab) {
        tab.rev += 1;
        tab.data = { ...tab.data, ...body.replace };
        return Response.json({ changeset: { rev: tab.rev }, warnings: [] });
      }
      doc.tabs.push({
        id: parts[3]!,
        name: body.replace.name ?? 'Tab',
        rev: 1,
        data: body.replace,
      });
      return Response.json({ changeset: { rev: 1 }, warnings: [] });
    }
    if (parts[4] === 'name' && tab) {
      const { name } = (await r.json()) as { name: string };
      writes.push(`rename ${tab.id} ${name}`);
      tab.name = name;
      tab.rev += 1;
      return Response.json({ tab: { id: tab.id, name, rev: tab.rev } });
    }
    if (parts.length === 4 && tab && r.method === 'DELETE') {
      writes.push(`delete ${tab.id}`);
      doc.tabs = doc.tabs.filter((t) => t !== tab);
      return new Response(null, { status: 204 });
    }
    if (parts.length === 4 && tab)
      return Response.json({ tab: { ...tab.data, name: tab.name, rev: tab.rev } });
    return undefined;
  };
  return { docs, writes, race, route };
}

const notebookFile = (pages: { id: string; bytes?: Uint8Array }[], lastModified = MODIFIED) =>
  rmdoc({
    id: NOTEBOOK,
    metadata: {
      visibleName: 'Meeting notes',
      type: 'DocumentType',
      createdTime: '1764400000000',
      lastModified: String(lastModified),
    },
    pages,
  });
const TWO_PAGES = [
  { id: 'p1', bytes: fixture('Normal_AB.rm') },
  { id: 'p2', bytes: fixture('Lines_v2.rm') },
];
// What a tab holds, as the origin fingerprints it.
const elementsOf = (tab: StoredTab) => (tab.data.elements ?? []) as Element[];
// A person drawing on a tab: one element more, the revision a save leaves.
const draw = (tab: StoredTab) => {
  tab.data = { ...tab.data, elements: [...elementsOf(tab), { id: 'mine', type: 'rectangle' }] };
  tab.rev += 1;
};

const OLD_PAGE = new TextEncoder().encode('reMarkable .lines file, version=5          ');

async function cli(api: ReturnType<typeof host>, argv: string[], file?: Uint8Array) {
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [api.route],
    bytes: file ? { '/work/notes.rmdoc': file } : {},
  });
  const code = await run(argv, io);
  const out = io.out();
  return { code, out, err: io.err(), json: () => JSON.parse(out) as Record<string, unknown> };
}
const importing = (...flags: string[]) => ['notebook', 'import', 'notes.rmdoc', '--json', ...flags];

describe('notebook import', () => {
  it('makes a document of a new notebook, a Sketch tab per page, its origin with it', async () => {
    const api = host();
    const made = await cli(api, importing(), notebookFile(TWO_PAGES));
    expect(made.code).toBe(0);
    const answer = made.json();
    // The contract's fields, in its order.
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
    expect(Object.keys((answer.tabs as object[])[0]!)).toEqual([
      'pageId',
      'tabId',
      'name',
      'action',
      'rev',
    ]);
    expect(answer).toMatchObject({
      target: 'notebook',
      action: 'created',
      dryRun: false,
      name: 'Meeting notes',
      notebookId: NOTEBOOK,
      notebookModifiedAt: MODIFIED,
      layer: null,
      tabs: [
        { pageId: 'p1', name: 'Page 1', action: 'created', rev: 1 },
        { pageId: 'p2', name: 'Page 2', action: 'created', rev: 1 },
      ],
      report: { pages: 2, pageErrors: [] },
    });
    expect(answer.url).toBe(`${HOST}/document/${answer.documentId as string}`);
    const doc = api.docs.get(answer.documentId as string)!;
    expect(doc.tabs[0]!.data).toMatchObject({ opensIn: 'draw', backgroundPattern: 'blank' });
    expect(doc.origin).toMatchObject({ notebookId: NOTEBOOK, modifiedAt: MODIFIED });
    expect(doc.origin!.pages).toEqual(
      doc.tabs.map((t, i) => ({
        pageId: `p${i + 1}`,
        tabId: t.id,
        rev: 1,
        fingerprint: layerFingerprint(elementsOf(t)),
      })),
    );
    expect(doc.folderId).toBeNull();
  });

  it('files a new document in --in, or at the top with root', async () => {
    const api = host();
    const filed = await cli(api, importing('--in', 'Notes'), notebookFile(TWO_PAGES));
    expect(api.docs.get(filed.json().documentId as string)!.folderId).toBe('f-notes');
    const top = await cli(api, importing('--in', 'root', '--as-new'), notebookFile(TWO_PAGES));
    expect(api.docs.get(top.json().documentId as string)!.folderId).toBeNull();
    const team = await cli(
      api,
      importing('--in', 'Studio notes', '--as-new'),
      notebookFile(TWO_PAGES),
    );
    expect(api.docs.get(team.json().documentId as string)).toMatchObject({
      folderId: 'f-studio',
      teamId: 't1',
    });
  });

  it('writes nothing when the notebook is unchanged', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const writes = api.writes.length;
    const again = await cli(api, importing(), notebookFile(TWO_PAGES));
    expect(again.code).toBe(0);
    expect(Object.keys((again.json().tabs as object[])[0]!)).toEqual([
      'pageId',
      'tabId',
      'name',
      'action',
      'rev',
    ]);
    expect(again.json()).toMatchObject({
      action: 'unchanged',
      documentId: first.documentId,
      tabs: [
        { pageId: 'p1', action: 'unchanged', rev: 1, name: 'Page 1' },
        { pageId: 'p2', action: 'unchanged', rev: 1, name: 'Page 2' },
      ],
    });
    expect(api.writes.length).toBe(writes);
  });

  it('replaces each page from its base, then writes the origin last', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const [t1, t2] = (first.tabs as { tabId: string }[]).map((t) => t.tabId);
    api.writes.length = 0;
    const again = await cli(
      api,
      importing(),
      notebookFile([...TWO_PAGES, { id: 'p3' }], MODIFIED + 1000),
    );
    expect(again.code).toBe(0);
    const answer = again.json();
    expect(answer).toMatchObject({
      action: 'replaced',
      tabs: [
        { pageId: 'p1', tabId: t1, action: 'replaced', rev: 2 },
        { pageId: 'p2', tabId: t2, action: 'replaced', rev: 2 },
        { pageId: 'p3', name: 'Page 3', action: 'created', rev: 1 },
      ],
    });
    const t3 = (answer.tabs as { tabId: string }[])[2]!.tabId;
    expect(api.writes).toEqual([
      `changeset ${t1} base 1`,
      `changeset ${t2} base 1`,
      `changeset ${t3}`,
      `PUT ${t1},${t2},${t3}`,
    ]);
    const doc = api.docs.get(first.documentId as string)!;
    expect(doc.origin).toMatchObject({ modifiedAt: MODIFIED + 1000 });
    expect(doc.origin!.pages).toHaveLength(3);
    expect(doc.origin!.pages).toEqual(
      doc.tabs.map((t, i) => ({
        pageId: `p${i + 1}`,
        tabId: t.id,
        rev: t.rev,
        fingerprint: layerFingerprint(elementsOf(t)),
      })),
    );
  });

  it('removes the tab of a page gone, renumbers default names, keeps a tab the person added', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const doc = api.docs.get(first.documentId as string)!;
    doc.tabs.push({ id: 'mine', name: 'My notes', rev: 1, folder: 'Extra', data: {} });
    const [t1, t2] = doc.tabs.map((t) => t.id);
    api.writes.length = 0;
    const again = await cli(api, importing(), notebookFile([TWO_PAGES[1]!], MODIFIED + 1));
    expect(again.json()).toMatchObject({
      tabs: [
        { pageId: 'p2', tabId: t2, name: 'Page 1', action: 'replaced', rev: 3 },
        { pageId: 'p1', tabId: t1, action: 'removed', rev: null },
      ],
    });
    expect(api.writes).toEqual([
      `changeset ${t2} base 1`,
      `rename ${t2} Page 1`,
      `delete ${t1}`,
      `PUT ${t2},mine`,
    ]);
  });

  it('refuses a document edited since its import, naming its tabs, exit 5', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const doc = api.docs.get(first.documentId as string)!;
    draw(doc.tabs[1]!);
    doc.tabs[1]!.name = 'Ideas';
    api.writes.length = 0;
    const refused = await cli(api, importing(), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(refused.code).toBe(5);
    expect(JSON.parse(refused.err)).toEqual({
      error: 'edited-since-import',
      message: 'Edited in LiveDoc since its last import: Ideas.',
      candidates: [`${doc.tabs[1]!.id} Ideas`],
      hint: 'run again with --replace-edited, or --as-new',
    });
    expect(api.writes).toEqual([]);
    const replaced = await cli(
      api,
      importing('--replace-edited'),
      notebookFile(TWO_PAGES, MODIFIED + 1),
    );
    expect(replaced.code).toBe(0);
    expect(api.writes[1]).toBe(`changeset ${doc.tabs[1]!.id}`);
    const beside = await cli(api, importing('--as-new'), notebookFile(TWO_PAGES, MODIFIED + 2));
    expect(beside.json()).toMatchObject({ action: 'created' });
    expect(beside.json().documentId).not.toBe(first.documentId);
  });

  it('does not take a save that changed no element for an edit, and replaces from its revision', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const doc = api.docs.get(first.documentId as string)!;
    // The editor opening a tab writes its defaults and moves the revision; no element changes.
    doc.tabs[1]!.data = { ...doc.tabs[1]!.data, theme: 'brand', backgroundColor: '#fbfaf7' };
    doc.tabs[1]!.rev = 3;
    api.writes.length = 0;
    const again = await cli(api, importing(), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(again.code).toBe(0);
    expect(again.json()).toMatchObject({ action: 'replaced', tabs: [{ rev: 2 }, { rev: 4 }] });
    expect(api.writes[1]).toBe(`changeset ${doc.tabs[1]!.id} base 3`);
  });

  it('reads a blank tab the api returns without elements as holding none', async () => {
    const api = host();
    const pages = [...TWO_PAGES, { id: 'p3' }];
    const first = (await cli(api, importing(), notebookFile(pages))).json();
    const doc = api.docs.get(first.documentId as string)!;
    delete doc.tabs[2]!.data.elements;
    doc.tabs[2]!.rev = 2;
    const again = await cli(api, importing(), notebookFile(pages, MODIFIED + 1));
    expect(again.code).toBe(0);
    expect(again.json()).toMatchObject({ action: 'replaced' });
  });

  it('reads a write that raced its base as edited since', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    api.race.tabId = (first.tabs as { tabId: string }[])[0]!.tabId;
    const raced = await cli(api, importing(), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(raced.code).toBe(5);
    expect(JSON.parse(raced.err)).toMatchObject({ error: 'edited-since-import' });
  });

  it('writes nothing under --dry-run, and says what it would do', async () => {
    const api = host();
    const fresh = await cli(api, importing('--dry-run'), notebookFile(TWO_PAGES));
    expect(fresh.json()).toMatchObject({
      action: 'created',
      dryRun: true,
      documentId: null,
      url: null,
      tabs: [{ rev: null }, { rev: null }],
    });
    expect(api.writes).toEqual([]);
    await cli(api, importing(), notebookFile(TWO_PAGES));
    api.writes.length = 0;
    const replace = await cli(api, importing('--dry-run'), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(replace.json()).toMatchObject({
      action: 'replaced',
      dryRun: true,
      tabs: [{ rev: null }, { rev: null }],
    });
    expect(api.writes).toEqual([]);
  });

  it('names the document --name gives, and lists the pages it could not read', async () => {
    const api = host();
    const made = await cli(
      api,
      [...importing('--name', 'Standup'), '--dry-run'],
      notebookFile([TWO_PAGES[0]!, { id: 'p2', bytes: OLD_PAGE }]),
    );
    expect(made.json()).toMatchObject({
      name: 'Standup',
      tabs: [{ pageId: 'p1' }],
      report: {
        pages: 2,
        pageErrors: [{ page: 2, pageId: 'p2', error: 'page-too-old' }],
      },
    });
    const text = await cli(
      api,
      ['notebook', 'import', 'notes.rmdoc', '--dry-run'],
      notebookFile(TWO_PAGES),
    );
    expect(text.out).toBe(
      '+ notebook (new) "Meeting notes" · created · 2 tabs · dry run, nothing written\n',
    );
  });

  it('refuses by name: no file, a damaged one, no page that lands, both --replace-edited and --as-new', async () => {
    const api = host();
    const missing = await cli(api, importing());
    expect(missing.code).toBe(3);
    expect(JSON.parse(missing.err)).toMatchObject({ error: 'file_not_found' });
    const damaged = await cli(api, importing(), new TextEncoder().encode('not a zip'));
    expect(damaged.code).toBe(1);
    expect(JSON.parse(damaged.err)).toMatchObject({ error: 'zip-damaged' });
    const old = await cli(api, importing(), notebookFile([{ id: 'p1', bytes: OLD_PAGE }]));
    expect(old.code).toBe(1);
    expect(JSON.parse(old.err)).toMatchObject({ error: 'page-too-old' });
    const both = await cli(api, importing('--replace-edited', '--as-new'), notebookFile(TWO_PAGES));
    expect(both.code).toBe(2);
    expect(JSON.parse(both.err)).toMatchObject({ error: 'usage' });
  });

  it('refuses a file over what a notebook may weigh before reading it', async () => {
    const api = host();
    const io = fakeIo({
      env: { LIVEDOC_TOKEN: TOKEN },
      routes: [api.route],
      bytes: { '/work/notes.rmdoc': { length: 101 * 1024 * 1024 } as Uint8Array },
    });
    expect(await run(importing(), io)).toBe(1);
    expect(JSON.parse(io.err())).toMatchObject({ error: 'notebook-too-big' });
  });
});

describe('notebook import, the edges', () => {
  it('reads a file by its absolute path', async () => {
    const api = host();
    const io = fakeIo({
      env: { LIVEDOC_TOKEN: TOKEN },
      routes: [api.route],
      bytes: { '/data/n.rmdoc': notebookFile(TWO_PAGES) },
    });
    expect(await run(['notebook', 'import', '/data/n.rmdoc', '--json'], io)).toBe(0);
  });

  it('dates a notebook without a valid modified date by its created date, else now', async () => {
    const api = host();
    const dated = (createdTime: string) =>
      rmdoc({
        id: NOTEBOOK,
        metadata: { visibleName: 'Old', type: 'DocumentType', createdTime, lastModified: '0' },
        pages: TWO_PAGES,
      });
    const byCreated = await cli(api, importing('--dry-run'), dated('1764400000000'));
    expect(byCreated.json().notebookModifiedAt).toBe(1764400000000);
    const byNow = await cli(api, importing('--dry-run'), dated('0'));
    expect(byNow.json().notebookModifiedAt).toBeGreaterThan(1764400000000);
  });

  it('leaves the tab of a page it cannot read this time, and leaves a tab gone out of an unchanged answer', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const [t1, t2] = (first.tabs as { tabId: string }[]).map((t) => t.tabId);
    const again = await cli(
      api,
      importing(),
      notebookFile([TWO_PAGES[0]!, { id: 'p2', bytes: OLD_PAGE }], MODIFIED + 1),
    );
    expect(again.json()).toMatchObject({
      tabs: [
        { tabId: t1, action: 'replaced' },
        { tabId: t2, action: 'unchanged', rev: 1 },
      ],
    });
    const doc = api.docs.get(first.documentId as string)!;
    doc.tabs = doc.tabs.filter((t) => t.id !== t2);
    const same = await cli(api, importing(), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(same.json()).toMatchObject({ action: 'unchanged', tabs: [{ tabId: t1 }] });
    expect(same.json().tabs).toHaveLength(1);
  });

  it('names a tab removed since as edited', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const t2 = (first.tabs as { tabId: string }[])[1]!.tabId;
    const doc = api.docs.get(first.documentId as string)!;
    doc.tabs = doc.tabs.filter((t) => t.id !== t2);
    const refused = await cli(api, importing(), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(refused.code).toBe(5);
    expect(JSON.parse(refused.err)).toMatchObject({ candidates: [`${t2} ${t2} (removed)`] });
  });

  it("passes on a server failure as the api's own", async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const [t1] = (first.tabs as { tabId: string }[]).map((t) => t.tabId);
    api.race.fail = `${t1}/changesets`;
    const failed = await cli(api, importing(), notebookFile(TWO_PAGES, MODIFIED + 1));
    expect(failed.code).toBe(7);
    api.race.fail = null;
    const gone = await cli(api, importing(), notebookFile([TWO_PAGES[1]!], MODIFIED + 1));
    expect(gone.code).toBe(0);
  });

  it('passes on a refused delete', async () => {
    const api = host();
    const first = (await cli(api, importing(), notebookFile(TWO_PAGES))).json();
    const [t1] = (first.tabs as { tabId: string }[]).map((t) => t.tabId);
    api.race.fail = `DELETE /documents/${first.documentId as string}/tabs/${t1}`;
    const failed = await cli(api, importing(), notebookFile([TWO_PAGES[1]!], MODIFIED + 1));
    expect(failed.code).toBe(7);
  });
});
