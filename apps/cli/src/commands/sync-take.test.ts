import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, textDoc, type HostDoc } from '../testing/link-host';

// `sync` sending a changed text document file back (docs/specs/027-repositories/native-files.md "A text document"):
// whole when only the file moved, kept when both moved until `--take file|livedoc <path>` settles it whole.

const folders = [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }];
const FODT = '/work/docs/Launch plan.fodt';
const RECORD = '/work/.livedoc/main/d-plan.json';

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
const RAN =
  '! docs/Launch plan.fodt: changed here and in LiveDoc while the sync ran; kept, never written over, and merged at the next sync';

// Written once, then changed here and in LiveDoc.
async function diverged() {
  const s = setup();
  await sync(s.io);
  await s.io.files.write(FODT, 'edited here');
  s.host.write('d-plan', 'Moved on');
  return s;
}

describe('sync --take', () => {
  it('sends the file whole over LiveDoc with --take file', async () => {
    const { io, host } = await diverged();
    const taken = await sync(io, '--take', 'file', 'docs/Launch plan.fodt');
    expect(taken.out[0]).toBe('~ docs/Launch plan.fodt  "Launch plan" · from the file · rev 1→3');
    expect(taken.code).toBe(EXIT.done);
    expect(host.sent).toEqual([
      {
        documentId: 'd-plan',
        baseRev: null,
        summary: 'From docs/Launch plan.fodt',
        path: 'docs/Launch plan.fodt',
        take: true,
      },
    ]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: from file: edited here');
    expect(recordOf(io)?.rev).toBe(3);
  });

  it('says how many comment threads --take file removes', async () => {
    const { io, host } = await diverged();
    host.sendThreads = { threadsResolved: 0, threadsRemoved: 2 };
    const taken = await sync(io, '--take', 'file', 'docs/Launch plan.fodt');
    expect(taken.out[0]).toBe(
      '~ docs/Launch plan.fodt  "Launch plan" · from the file · 2 comment threads removed · rev 1→3',
    );
  });

  it('writes LiveDoc’s bytes over the file with --take livedoc', async () => {
    const { io, host } = await diverged();
    const taken = await sync(io, '--take', 'livedoc', 'docs/Launch plan.fodt');
    expect(taken.out[0]).toBe(
      '~ docs/Launch plan.fodt  "Launch plan" · LiveDoc\'s version over the file · rev 1→2',
    );
    expect(host.sent).toEqual([]);
    expect(file(io, FODT)).toBe('fodt of Launch plan: Moved on');
  });

  it('says a take no changed file holds', async () => {
    const { io } = setup();
    await sync(io);
    const unused = await sync(io, '--take', 'file', 'docs/Launch plan.fodt');
    expect(unused.out).toContain(
      '? docs/Launch plan.fodt: nothing to take; the file is not changed here',
    );
  });

  it('refuses a take without paths, paths without a take, a watched take and a path no link holds', async () => {
    const { io } = setup();
    for (const args of [
      ['--take', 'file'],
      ['docs/Launch plan.fodt'],
      ['--take', 'file', '--watch', 'docs/Launch plan.fodt'],
      ['--take', 'file', 'elsewhere/x.fodt'],
      ['--take', 'file', 'docs'],
    ]) {
      const refused = await sync(io, ...args);
      expect(refused.code).toBe(EXIT.usage);
    }
  });
});

describe('sync sending a file back', () => {
  it('says what a dry run would send, and sends nothing', async () => {
    const { io, host } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    const dry = await sync(io, '--dry-run');
    expect(dry.out[0]).toBe('~ docs/Launch plan.fodt  "Launch plan" · would be sent from the file');
    expect(host.sent).toEqual([]);
  });

  it('keeps the file when LiveDoc moved while it was sent', async () => {
    const { io, host, hooks } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    hooks.before = async (request) => {
      if (request.method === 'POST') host.write('d-plan', 'Typed meanwhile');
    };
    const stale = await sync(io);
    expect(stale.out[0]).toBe(RAN);
    expect(stale.code).toBe(EXIT.rejected);
    expect(file(io, FODT)).toBe('edited here');
  });

  it('reports a file that does not read, and one this token may not send', async () => {
    const { io, host } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    host.refuseSend = { status: 400, error: 'package_encrypted' };
    expect((await sync(io)).out[0]).toBe(
      '? docs/Launch plan.fodt: does not read as a text document (This file is protected by a password. Remove the password, then open it again.); kept, never written over',
    );
    host.refuseSend = { status: 403, error: 'forbidden_operation' };
    expect((await sync(io)).out[0]).toBe(
      '? docs/Launch plan.fodt: not sent: The api refused the file (forbidden_operation).; kept, never written over',
    );
    expect(file(io, FODT)).toBe('edited here');
  });

  it('keeps the file on a failure, and stops on a refused credential', async () => {
    const { io, host } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    host.refuseSend = { status: 503, error: 'busy' };
    const failed = await sync(io);
    expect(failed.out[0]).toMatch(/^! "Launch plan": .+; files kept$/);
    expect(failed.code).toBe(EXIT.failure);
    host.refuseSend = { status: 401, error: 'unauthorized' };
    expect((await sync(io)).code).toBe(EXIT.auth);
    expect(file(io, FODT)).toBe('edited here');
  });

  it('never writes over a file saved again while it was sent, nor sends one saved after the survey', async () => {
    const after = setup();
    await sync(after.io);
    await after.io.files.write(FODT, 'edited here');
    after.hooks.before = async (request) => {
      if (request.method === 'POST') await after.io.files.write(FODT, 'saved again');
    };
    expect((await sync(after.io)).out[0]).toBe(RAN);
    expect(file(after.io, FODT)).toBe('saved again');

    const before = setup([
      textDoc('d-plan', 'Launch plan', { folderId: 'games' }),
      textDoc('d-a', 'A', { folderId: 'games' }),
    ]);
    await sync(before.io);
    await before.io.files.write(FODT, 'edited here');
    before.host.write('d-a', 'A moved');
    before.hooks.before = async (_request, url) => {
      if (url.pathname.endsWith('/text-documents/d-a-w/file'))
        await before.io.files.write(FODT, 'saved again');
    };
    await sync(before.io);
    expect(before.host.sent).toEqual([]);
  });

  it('sends a file whose document was renamed, then writes it at its new name', async () => {
    const { io, host } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    host.doc('d-plan').name = 'Go-live plan';
    const moved = await sync(io);
    expect(moved.out[0]).toBe(
      '~ docs/Go-live plan.fodt  "Go-live plan" · from the file · from docs/Launch plan.fodt · rev 1→2',
    );
    expect(io.fileMap.has(FODT)).toBe(false);
    expect(file(io, '/work/docs/Go-live plan.fodt')).toBe(
      'fodt of Go-live plan: from file: edited here',
    );
  });

  it('never sends onto a file livedoc did not write at the new name', async () => {
    const { io, host } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    await io.files.write('/work/docs/Go-live plan.fodt', 'someone else’s');
    host.doc('d-plan').name = 'Go-live plan';
    await sync(io);
    expect(host.sent).toEqual([]);
    expect(file(io, '/work/docs/Go-live plan.fodt')).toBe('someone else’s');
  });

  it('never sends when a file appears at the new name while the pass runs', async () => {
    const { io, host, hooks } = setup([
      textDoc('d-plan', 'Launch plan', { folderId: 'games' }),
      textDoc('d-a', 'A', { folderId: 'games' }),
    ]);
    await sync(io);
    await io.files.write(FODT, 'edited here');
    host.doc('d-plan').name = 'Go-live plan';
    host.write('d-a', 'A moved');
    hooks.before = async (_request, url) => {
      if (url.pathname.endsWith('/text-documents/d-a-w/file'))
        await io.files.write('/work/docs/Go-live plan.fodt', 'appeared');
    };
    await sync(io);
    expect(host.sent).toEqual([]);
    expect(file(io, '/work/docs/Go-live plan.fodt')).toBe('appeared');
  });

  it('keeps the file as it is when reading the tab back after sending fails', async () => {
    const { io, host, hooks } = setup();
    await sync(io);
    await io.files.write(FODT, 'edited here');
    hooks.before = async (request) => {
      if (request.method === 'POST') host.doc('d-plan').tabs[0]!.failFile = 503;
    };
    const failed = await sync(io);
    expect(failed.out[0]).toMatch(/^! "Launch plan": .+; files kept$/);
    expect(file(io, FODT)).toBe('edited here');
  });
});
