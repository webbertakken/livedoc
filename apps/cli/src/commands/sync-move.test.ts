import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, textDoc, type HostDoc } from '../testing/link-host';

// `sync` judging a text document file moved in the repository (docs/specs/027-repositories/native-files.md "Renames
// and moves"; agents-and-sync.md "Repository sync", Moving and renaming; the blueprint's Phase 4a): its document
// renamed and refiled as the new path says, the record following the file.

const toml = (extra = '') =>
  `[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n${extra}`;

function setup(docs: HostDoc[], extra = '') {
  const host = linkHost(docs, [
    { id: 'games', name: 'Minigames', parentId: null, teamId: null },
    { id: 'specs', name: 'Specs', parentId: 'games', teamId: null },
  ]);
  const hooks: { before: (request: Request, url: URL) => Promise<void> } = {
    before: async () => {},
  };
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [
      async (request, url) => {
        await hooks.before(request, url);
        return host.route(request, url);
      },
    ],
    files: { '/work/livedoc.toml': toml(extra) },
  });
  return { host, io, hooks };
}

async function sync(io: FakeIo, ...args: string[]) {
  const [outBefore, errBefore] = [io.out().length, io.err().length];
  const code = await run(['sync', ...args], io);
  return {
    code,
    out: io.out().slice(outBefore).split('\n').filter(Boolean),
    err: io.err().slice(errBefore),
  };
}

const plan = () => textDoc('d-plan', 'Plan', { folderId: 'games' });
const file = (io: FakeIo, path: string) => io.fileMap.get(path)?.data;
const recordOf = (io: FakeIo) =>
  JSON.parse(file(io, '/work/.livedoc/main/d-plan.json') ?? 'null') as SyncRecord | null;

// A file moved by hand (`git mv`): its bytes at the new path, none at the old.
function mv(io: FakeIo, from: string, to: string) {
  io.fileMap.set(`/work/docs/${to}`, io.fileMap.get(`/work/docs/${from}`)!);
  const bytes = io.byteMap.get(`/work/docs/${from}`);
  if (bytes) io.byteMap.set(`/work/docs/${to}`, bytes);
  io.fileMap.delete(`/work/docs/${from}`);
  io.byteMap.delete(`/work/docs/${from}`);
}
// A file saved by hand at its path.
function save(io: FakeIo, path: string, data: string) {
  io.byteMap.delete(`/work/docs/${path}`);
  io.fileMap.set(`/work/docs/${path}`, { data, mode: 0o644 });
}
const writes = (host: ReturnType<typeof linkHost>) =>
  host.asked.filter((a) => a.startsWith('PUT') || a.startsWith('POST') || a.startsWith('DELETE'));

describe('sync moving a text document file', () => {
  it('renames and refiles its document into the folder the new path names, and follows the file', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    const bytes = file(io, '/work/docs/Plan.fodt');
    mv(io, 'Plan.fodt', 'Specs/Drafts/Roadmap.fodt');
    const moved = await sync(io);
    expect(moved.out).toEqual([
      '~ docs/Specs/Drafts/Roadmap.fodt  "Roadmap" · moved here from docs/Plan.fodt',
      '~ docs/INDEX.md',
      '1 written',
    ]);
    expect(moved.code).toBe(EXIT.done);
    expect(writes(host)).toEqual([
      'PUT /documents/d-plan',
      'POST /folders',
      'PUT /documents/d-plan/folder',
    ]);
    const drafts = host.folders.find((f) => f.name === 'Drafts')!;
    expect(drafts.parentId).toBe('specs');
    expect(host.doc('d-plan')).toMatchObject({ name: 'Roadmap', folderId: drafts.id });
    // The file stays as it was; its record follows it.
    expect(file(io, '/work/docs/Specs/Drafts/Roadmap.fodt')).toBe(bytes);
    expect(recordOf(io)).toMatchObject({ path: 'Specs/Drafts/Roadmap.fodt', rev: 1 });
    const next = await sync(io);
    expect(next.out.at(-1)).toBe('1 in step');
    expect(file(io, '/work/docs/INDEX.md')).toContain('Specs/Drafts/Roadmap.fodt');
  });

  it('writes LiveDoc’s bytes at the new path when the document moved on meanwhile', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    host.write('d-plan', 'new words');
    const { out } = await sync(io);
    expect(out[0]).toBe(
      '~ docs/Roadmap.fodt  "Roadmap" · moved here from docs/Plan.fodt · rev 1→2',
    );
    expect(file(io, '/work/docs/Roadmap.fodt')).toBe('fodt of Roadmap: new words');
    expect(recordOf(io)).toMatchObject({ path: 'Roadmap.fodt', rev: 2 });
  });

  it('writes a package moved under the flat form as its .fodt', async () => {
    const { io } = setup([plan()], '[text-documents]\nform = "package"\n');
    await sync(io);
    io.fileMap.set('/work/livedoc.toml', { data: toml(), mode: 0o600 });
    mv(io, 'Plan.odt', 'Specs/Plan.odt');
    const { out } = await sync(io);
    expect(out[0]).toBe('~ docs/Specs/Plan.fodt  "Plan" · moved here from docs/Plan.odt');
    expect(io.fileMap.has('/work/docs/Specs/Plan.odt')).toBe(false);
    expect(file(io, '/work/docs/Specs/Plan.fodt')).toBe('fodt of Plan: Plan words');
  });

  it('keeps LiveDoc’s name when the document was renamed there too, moving the file to it', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Brief.fodt');
    host.doc('d-plan').name = 'Roadmap';
    const { out } = await sync(io);
    expect(out[0]).toBe(
      '~ docs/Roadmap.fodt  "Roadmap" · from docs/Brief.fodt · renamed here and in LiveDoc; LiveDoc\'s name kept',
    );
    expect(writes(host)).toEqual([]);
    expect(io.fileMap.has('/work/docs/Brief.fodt')).toBe(false);
    expect(recordOf(io)).toMatchObject({ path: 'Roadmap.fodt' });
  });

  it('holds a move back whose name is no file name: nothing renamed, the record kept', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Plan .fodt');
    const { out, code } = await sync(io);
    expect(out[0]).toMatch(
      /^\? docs\/Plan \.fodt: not moved here from docs\/Plan\.fodt: .+; nothing changed$/,
    );
    expect(code).toBe(EXIT.rejected);
    expect(writes(host)).toEqual([]);
    expect(recordOf(io)).toMatchObject({ path: 'Plan.fodt' });
  });

  it('reports the api’s refusal of the rename in its words and changes nothing', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    host.refuseMove = { status: 403, error: 'forbidden' };
    const { out, code } = await sync(io);
    expect(out[0]).toMatch(/^\? docs\/Roadmap\.fodt: not sent: .+; kept, never written over$/);
    expect(code).toBe(EXIT.rejected);
    expect(recordOf(io)).toMatchObject({ path: 'Plan.fodt' });
    // A refile alone, refused the same way.
    mv(io, 'Roadmap.fodt', 'Specs/Plan.fodt');
    const refiled = await sync(io);
    expect(refiled.out[0]).toMatch(
      /^\? docs\/Specs\/Plan\.fodt: not sent: .+; kept, never written over$/,
    );
    expect(host.doc('d-plan').folderId).toBe('games');
  });

  it('keeps a file saved again while the sync moved it, and sends it at the next sync', async () => {
    const { io, hooks } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    hooks.before = async (request) => {
      if (request.method === 'PUT') save(io, 'Roadmap.fodt', 'saved again');
    };
    const { out } = await sync(io);
    expect(out[0]).toBe('~ docs/Roadmap.fodt  "Roadmap" · moved here from docs/Plan.fodt');
    expect(file(io, '/work/docs/Roadmap.fodt')).toBe('saved again');
    expect(recordOf(io)).toMatchObject({ path: 'Roadmap.fodt', rev: 1 });
    hooks.before = async () => {};
    expect((await sync(io)).out[0]).toBe(
      '~ docs/Roadmap.fodt  "Roadmap" · from the file · rev 1→2',
    );
  });

  it('says what a dry run would move and changes nothing; link status names the state', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    const { out } = await sync(io, '--dry-run');
    expect(out[0]).toBe('~ docs/Roadmap.fodt  "Roadmap" · would move here from docs/Plan.fodt');
    expect(writes(host)).toEqual([]);
    expect(recordOf(io)).toMatchObject({ path: 'Plan.fodt' });
    await run(['link', 'status'], io);
    expect(io.out()).toMatch(/moved\s+\S+\s+"Plan"/);
  });

  it('reads a file moved and changed as a delete and a new document', async () => {
    const { io, host } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    save(io, 'Roadmap.fodt', '<office:document>changed</office:document>');
    const { out } = await sync(io);
    expect(out).toContain(
      '- docs/Plan.fodt  "Plan" · deleted here, in the Trash for 30 days · restore: livedoc document restore d-plan',
    );
    expect(out).toContain('+ docs/Roadmap.fodt  "Roadmap" · adopted as a text document');
    expect(host.doc('d-plan')).toMatchObject({ name: 'Plan', state: 'trashed' });
  });

  it('leaves everything as it was when LiveDoc fails the rename, and stops at a refused credential', async () => {
    const { io, host, hooks } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    host.refuseMove = { status: 503, error: 'busy' };
    const failed = await sync(io);
    expect(failed.out[0]).toBe('! "Roadmap": https://docs.nu failed (HTTP 503); files kept');
    expect(failed.code).toBe(EXIT.failure);
    expect(recordOf(io)).toMatchObject({ path: 'Plan.fodt' });
    host.refuseMove = null;
    hooks.before = async (request) => {
      if (request.method === 'PUT') throw new TypeError('fetch failed');
    };
    expect((await sync(io)).out[0]).toMatch(/^! "Roadmap": .+; files kept$/);
    hooks.before = async () => {};
    host.refuseMove = { status: 401, error: 'unauthorised' };
    expect((await sync(io)).code).toBe(EXIT.auth);
    expect(recordOf(io)).toMatchObject({ path: 'Plan.fodt' });
  });

  it('records the move when LiveDoc’s bytes cannot be read after it, and writes them at the next sync', async () => {
    const { io, host, hooks } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    host.write('d-plan', 'new words');
    hooks.before = async (request) => {
      if (request.method === 'PUT') host.doc('d-plan').tabs[0]!.failFile = 503;
    };
    const { out } = await sync(io);
    expect(out[0]).toMatch(/^! "Roadmap": .+; files kept$/);
    expect(recordOf(io)).toMatchObject({ path: 'Roadmap.fodt', rev: 1 });
    hooks.before = async () => {};
    host.doc('d-plan').tabs[0]!.failFile = undefined;
    expect((await sync(io)).out[0]).toBe('~ docs/Roadmap.fodt  "Roadmap" · rev 1→2');
    expect(file(io, '/work/docs/Roadmap.fodt')).toBe('fodt of Roadmap: new words');
  });

  it('records the move but keeps a file saved again while LiveDoc moved on, merging it at the next sync', async () => {
    const { io, host, hooks } = setup([plan()]);
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    host.write('d-plan', 'new words');
    hooks.before = async (request) => {
      if (request.method === 'PUT') save(io, 'Roadmap.fodt', 'saved again');
    };
    const { out } = await sync(io);
    expect(out[0]).toBe(
      '! docs/Roadmap.fodt: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync',
    );
    expect(file(io, '/work/docs/Roadmap.fodt')).toBe('saved again');
    expect(recordOf(io)).toMatchObject({ path: 'Roadmap.fodt', rev: 1 });
  });

  it('holds a move back onto another document’s name, or into a folder when the link covers none', async () => {
    const { io } = setup([plan(), textDoc('d-brief', 'Brief', { folderId: 'games' })]);
    await sync(io);
    mv(io, 'Plan.fodt', 'brief.fodt');
    expect((await sync(io)).out[0]).toBe(
      '? docs/brief.fodt: not moved here from docs/Plan.fodt: docs/Brief.fodt already holds a document of that name; rename one; nothing changed',
    );
    const listed = setup([plan()]);
    listed.io.fileMap.set('/work/livedoc.toml', {
      data: '[covers]\ndocuments = ["d-plan"]\n[mirror]\nlevel = "files"\ndir = "docs"\n',
      mode: 0o600,
    });
    await sync(listed.io);
    mv(listed.io, 'Plan.fodt', 'Specs/Plan.fodt');
    expect((await sync(listed.io)).out[0]).toBe(
      '? docs/Specs/Plan.fodt: not moved here from docs/Plan.fodt: the link covers no folder this account can read; nothing changed',
    );
  });
});

// A text document as its ODF flat file, one paragraph per line.
const fodt = (paragraphs: string[]) =>
  `<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text>${paragraphs.map((p) => `<text:p>${p}</text:p>`).join('')}</office:text></office:body></office:document>`;
const PARAGRAPHS = ['The launch plan', 'Ship in spring', 'Budget agreed', 'Owners named'];

// A host whose files are real ODF, so how alike two files are can be read.
function realSetup() {
  const set = setup([textDoc('d-plan', 'Plan', { folderId: 'games' })]);
  set.host.rawFiles = true;
  set.host.write('d-plan', fodt(PARAGRAPHS));
  return set;
}

describe('sync moving a text document file that changed as it moved', () => {
  it('moves the document and then sends the change, when the text is alike enough', async () => {
    const { io, host } = realSetup();
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    save(io, 'Roadmap.fodt', fodt([...PARAGRAPHS.slice(0, 3), 'Owners named: Ada']));
    const { out, code } = await sync(io);
    expect(out.slice(0, 2)).toEqual([
      '~ docs/Roadmap.fodt  "Roadmap" · moved here from docs/Plan.fodt',
      '~ docs/Roadmap.fodt  "Roadmap" · from the file · rev 2→3',
    ]);
    expect(code).toBe(EXIT.done);
    expect(host.doc('d-plan').name).toBe('Roadmap');
    expect(host.sent).toEqual([
      expect.objectContaining({
        documentId: 'd-plan',
        baseRev: 2,
        summary: 'From docs/Roadmap.fodt',
      }),
    ]);
    expect(recordOf(io)).toMatchObject({ path: 'Roadmap.fodt', rev: 3 });
  });

  it('merges the change when LiveDoc moved on too', async () => {
    const { io, host } = realSetup();
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    save(io, 'Roadmap.fodt', fodt([...PARAGRAPHS.slice(0, 3), 'Owners named: Ada']));
    host.write('d-plan', fodt([...PARAGRAPHS, 'Risks listed']));
    const { out } = await sync(io);
    expect(out.slice(0, 2)).toEqual([
      '~ docs/Roadmap.fodt  "Roadmap" · moved here from docs/Plan.fodt',
      '~ docs/Roadmap.fodt  "Roadmap" · merged from the file · rev 2→4',
    ]);
    expect(host.merges).toEqual([
      expect.objectContaining({ documentId: 'd-plan', base: fodt(PARAGRAPHS) }),
    ]);
  });

  it('says what a dry run would move, changed here too', async () => {
    const { io } = realSetup();
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    save(io, 'Roadmap.fodt', fodt([...PARAGRAPHS.slice(0, 3), 'Owners named: Ada']));
    expect((await sync(io, '--dry-run')).out[0]).toBe(
      '~ docs/Roadmap.fodt  "Roadmap" · would move here from docs/Plan.fodt · changed here too',
    );
  });

  it('reads a file too unlike the one that went as a delete and a new document', async () => {
    const { io, host } = realSetup();
    await sync(io);
    mv(io, 'Plan.fodt', 'Roadmap.fodt');
    save(io, 'Roadmap.fodt', fodt([PARAGRAPHS[0]!, 'Something', 'else', 'entirely']));
    const { out } = await sync(io);
    expect(out).toContain(
      '- docs/Plan.fodt  "Plan" · deleted here, in the Trash for 30 days · restore: livedoc document restore d-plan',
    );
    expect(out).toContain('+ docs/Roadmap.fodt  "Roadmap" · adopted as a text document');
    expect(host.doc('d-plan').state).toBe('trashed');
  });

  it('names two files alike enough, and reads them as a delete and new documents', async () => {
    const { io, host } = realSetup();
    await sync(io);
    mv(io, 'Plan.fodt', 'A.fodt');
    save(io, 'A.fodt', fodt([...PARAGRAPHS, 'One more']));
    save(io, 'B.fodt', fodt([...PARAGRAPHS, 'Another']));
    const { out } = await sync(io);
    expect(out[0]).toBe(
      '? docs/Plan.fodt: not read as a move: docs/A.fodt, docs/B.fodt are each alike enough; judged as a delete and new documents',
    );
    expect(out).toContain('+ docs/A.fodt  "A" · adopted as a text document');
    expect(out).toContain('+ docs/B.fodt  "B" · adopted as a text document');
    expect(host.doc('d-plan').state).toBe('trashed');
  });
});
