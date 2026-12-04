import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, textDoc, type HostDoc } from '../testing/link-host';

// `sync` merging a text document file changed here and in LiveDoc by its text (docs/specs/027-repositories/
// native-files.md "A text document", both moved), from the nearest base: the bytes it last wrote, then git's.

const folders = [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }];
const FODT = '/work/docs/Launch plan.fodt';
const RECORD = '/work/.livedoc/main/d-plan.json';
const WRITTEN = 'fodt of Launch plan: Launch plan words';
const P = 'docs/Launch plan.fodt';
const TAKE = `Keep one whole: livedoc sync --take file ${P}, or --take livedoc ${P}`;
const RAN = `! ${P}: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync`;

function setup(docs: HostDoc[] = [textDoc('d-plan', 'Launch plan', { folderId: 'games' })]) {
  const host = linkHost(docs, folders);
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
    files: {
      '/work/livedoc.toml': '[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n',
    },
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

const file = (io: FakeIo, path: string) => io.fileMap.get(path)?.data;
const recordOf = (io: FakeIo) => JSON.parse(file(io, RECORD) ?? 'null') as SyncRecord | null;
const basesOf = (io: FakeIo) => [...io.fileMap.keys()].filter((k) => k.includes('/bases/'));
const forgetBases = (io: FakeIo) => {
  for (const k of basesOf(io)) io.fileMap.delete(k);
};

// Written once, then changed here and in LiveDoc.
async function diverged() {
  const s = setup();
  await sync(s.io);
  await s.io.files.write(FODT, 'edited here');
  s.host.write('d-plan', 'Moved on');
  return s;
}

describe('sync merging a text document file', () => {
  it('merges it from the bytes it was last written as, then writes the tab’s bytes over it', async () => {
    const { io, host } = await diverged();
    const merged = await sync(io);
    expect(merged.out[0]).toBe(`~ ${P}  "Launch plan" · merged from the file · rev 1→3`);
    expect(merged.code).toBe(EXIT.done);
    expect(host.merges).toEqual([
      { documentId: 'd-plan', base: WRITTEN, path: P, summary: `From ${P}` },
    ]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: merged: edited here');
    expect(recordOf(io)?.rev).toBe(3);
    expect((await sync(io)).out).toEqual(['1 in step']);
  });

  it('says each stretch both changed, its note on LiveDoc’s paragraph', async () => {
    const { io, host } = await diverged();
    host.mergeAnswer = {
      conflicts: [
        { paragraph: 2, kind: 'text' },
        { paragraph: 3, kind: 'formatting' },
        { paragraph: 4, kind: 'table' },
        { paragraph: 5, kind: 'comment' },
      ],
      unapplied: [],
    };
    const merged = await sync(io);
    expect(merged.out.slice(0, 5)).toEqual([
      `~ ${P}  "Launch plan" · merged from the file · rev 1→3`,
      `? ${P}: ¶2 changed here and in LiveDoc; LiveDoc's text kept, the file's noted on it`,
      `? ${P}: ¶3 formatted here and in LiveDoc; LiveDoc's formatting kept, the file's noted on it`,
      `? ${P}: ¶4 changed here and in LiveDoc; LiveDoc's table kept, the file's noted on it`,
      `? ${P}: ¶5 changed here and in LiveDoc; LiveDoc's comment kept, the file's noted on it`,
    ]);
    expect(merged.code).toBe(EXIT.done);
  });

  it('says the comment threads a merge resolved rather than deleted, written or kept', async () => {
    const { io, host } = await diverged();
    host.mergeAnswer = {
      conflicts: [],
      unapplied: [],
      threadsResolved: 2,
      repliesRemoved: [{ author: 'Bo', words: 'Old reply.' }],
    };
    expect((await sync(io)).out.slice(0, 3)).toEqual([
      `~ ${P}  "Launch plan" · merged from the file · rev 1→3`,
      `? ${P}: 2 comment threads the file removed are resolved in LiveDoc, not deleted`,
      `? ${P}: removed a reply by Bo, as the file did: "Old reply."`,
    ]);
    const again = await diverged();
    again.host.mergeAnswer = { conflicts: [], unapplied: [{ kind: 'a note' }], threadsResolved: 1 };
    expect((await sync(again.io)).out.slice(0, 3)).toEqual([
      `! ${P}: merged its text; 1 change not applied, the file kept. ${TAKE}`,
      '    a note',
      `? ${P}: 1 comment thread the file removed is resolved in LiveDoc, not deleted`,
    ]);
  });

  it('keeps the file and its record when changes were not applied, listing each under it', async () => {
    const { io, host } = await diverged();
    host.mergeAnswer = {
      conflicts: [{ paragraph: 1, kind: 'text' }],
      unapplied: [{ kind: 'formatting', paragraph: 4 }, { kind: 'a comment' }],
    };
    const kept = await sync(io);
    expect(kept.out).toEqual([
      `! ${P}: merged its text; 2 changes not applied, the file kept. ${TAKE}`,
      '    formatting · ¶4',
      '    a comment',
      `? ${P}: ¶1 changed here and in LiveDoc; LiveDoc's text kept, the file's noted on it`,
      '1 refused',
    ]);
    expect(kept.code).toBe(EXIT.rejected);
    expect(file(io, FODT)).toBe('edited here');
    expect(recordOf(io)?.rev).toBe(1);
    // A later sync merges again from the same base, until one side is taken.
    await sync(io);
    expect(host.merges.map((m) => m.base)).toEqual([WRITTEN, WRITTEN]);
  });

  it('says what a dry run would merge, merging nothing', async () => {
    const { io, host } = await diverged();
    const dry = await sync(io, '--dry-run');
    expect(dry.out[0]).toBe(`~ ${P}  "Launch plan" · would be merged from the file`);
    expect(host.merges).toEqual([]);
  });

  it('takes the base from git, committed then staged, when its hash is the record’s', async () => {
    const answer = (spec: string, bytes: string) => (_c: string, args: readonly string[]) =>
      args.includes('show') && args.at(-1) === spec
        ? { code: 0, stdout: bytes, bytes: new TextEncoder().encode(bytes) }
        : { code: 128, stdout: '' };
    for (const spec of ['HEAD:./Launch plan.fodt', ':./Launch plan.fodt']) {
      const { io, host } = await diverged();
      forgetBases(io);
      io.runTool = async (c, args) => answer(spec, WRITTEN)(c, args);
      await sync(io);
      expect(host.merges[0]!.base).toBe(WRITTEN);
    }
    const { io, host } = await diverged();
    forgetBases(io);
    io.runTool = async (c, args) => answer('HEAD:./Launch plan.fodt', 'other bytes')(c, args);
    await sync(io);
    expect(host.merges[0]!.base).toBeNull();
  });

  it('merges without a base when none is found', async () => {
    const { io, host } = await diverged();
    forgetBases(io);
    await sync(io);
    expect(host.merges[0]!.base).toBeNull();
  });

  it('keeps a file that matches its record as a base', async () => {
    const { io } = setup();
    await sync(io);
    expect(basesOf(io)).toHaveLength(1);
    forgetBases(io);
    await sync(io);
    expect(basesOf(io)).toHaveLength(1);
    await sync(io);
    expect(basesOf(io)).toHaveLength(1);
  });

  it('reports a merge the api refuses, and keeps the file on a failure', async () => {
    const { io, host } = await diverged();
    host.refuseSend = { status: 400, error: 'package_encrypted' };
    expect((await sync(io)).out[0]).toBe(
      `? ${P}: does not read as a text document (This file is protected by a password. Remove the password, then open it again.); kept, never written over`,
    );
    host.refuseSend = { status: 403, error: 'forbidden_operation' };
    expect((await sync(io)).out[0]).toBe(
      `? ${P}: not sent: The api refused the file (forbidden_operation).; kept, never written over`,
    );
    // LiveDoc kept moving through the merge's attempts: kept, merged again at the next sync.
    host.refuseSend = { status: 412, error: 'stale_sheet' };
    expect((await sync(io)).out[0]).toBe(RAN);
    host.refuseSend = { status: 503, error: 'busy' };
    const failed = await sync(io);
    expect(failed.out[0]).toMatch(/^! "Launch plan": .+; files kept$/);
    host.refuseSend = { status: 401, error: 'unauthorized' };
    expect((await sync(io)).code).toBe(EXIT.auth);
    expect(file(io, FODT)).toBe('edited here');
  });

  it('never writes over a file saved again while it merged', async () => {
    const { io, hooks } = await diverged();
    hooks.before = async (request) => {
      if (request.method === 'POST') await io.files.write(FODT, 'saved again');
    };
    expect((await sync(io)).out[0]).toBe(RAN);
    expect(file(io, FODT)).toBe('saved again');
  });

  it('never merges a file saved after the survey, nor one whose new name holds another file', async () => {
    const before = setup([
      textDoc('d-plan', 'Launch plan', { folderId: 'games' }),
      textDoc('d-a', 'A', { folderId: 'games' }),
    ]);
    await sync(before.io);
    await before.io.files.write(FODT, 'edited here');
    before.host.write('d-plan', 'Moved on');
    before.host.write('d-a', 'A moved');
    before.hooks.before = async (_request, url) => {
      if (url.pathname.endsWith('/text-documents/d-a-w/file'))
        await before.io.files.write(FODT, 'saved again');
    };
    await sync(before.io);
    expect(before.host.merges).toEqual([]);

    const moved = setup([
      textDoc('d-plan', 'Launch plan', { folderId: 'games' }),
      textDoc('d-a', 'A', { folderId: 'games' }),
    ]);
    await sync(moved.io);
    await moved.io.files.write(FODT, 'edited here');
    moved.host.doc('d-plan').name = 'Go-live plan';
    moved.host.write('d-plan', 'Moved on');
    moved.host.write('d-a', 'A moved');
    moved.hooks.before = async (_request, url) => {
      if (url.pathname.endsWith('/text-documents/d-a-w/file'))
        await moved.io.files.write('/work/docs/Go-live plan.fodt', 'appeared');
    };
    await sync(moved.io);
    expect(moved.host.merges).toEqual([]);
    expect(file(moved.io, '/work/docs/Go-live plan.fodt')).toBe('appeared');
  });

  it('writes a merged file at its document’s new name', async () => {
    const { io, host } = await diverged();
    host.doc('d-plan').name = 'Go-live plan';
    const merged = await sync(io);
    expect(merged.out[0]).toBe(
      `~ docs/Go-live plan.fodt  "Go-live plan" · merged from the file · from ${P} · rev 1→3`,
    );
    expect(io.fileMap.has(FODT)).toBe(false);
  });

  it('keeps the file as it is when reading the tab back after merging fails', async () => {
    const { io, host, hooks } = await diverged();
    hooks.before = async (request) => {
      if (request.method === 'POST') host.doc('d-plan').tabs[0]!.failFile = 503;
    };
    expect((await sync(io)).out[0]).toMatch(/^! "Launch plan": .+; files kept$/);
    expect(file(io, FODT)).toBe('edited here');
  });
});
