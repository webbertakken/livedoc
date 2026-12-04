import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, textDoc, type HostDoc } from '../testing/link-host';

// `sync` judging a text document file deleted in the repository (docs/specs/027-repositories/native-files.md
// "Deletes"; agents-and-sync.md "Repository sync", Deleting; the blueprint's Phase 4b): its document to the Trash
// where a delete acts, written again when LiveDoc changed it since, a folder emptied going with it, and nothing done
// when the directory is gone whole.

const toml = (extra = '') =>
  `[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n${extra}`;

type Git = { head?: string | null; origin?: string | null };

// Git as the sync asks it: a work tree on `head` (null: detached) whose clone knows `origin` as the default branch.
const gitTool = (git: Git) => (_command: string, args: readonly string[]) => {
  const ask = args.slice(2).join(' ');
  if (ask === 'rev-parse --absolute-git-dir') return { code: 0, stdout: '/work/.git\n' };
  if (ask === 'symbolic-ref --quiet --short HEAD')
    return git.head ? { code: 0, stdout: `${git.head}\n` } : { code: 1, stdout: '' };
  if (ask === 'symbolic-ref --quiet --short refs/remotes/origin/HEAD')
    return git.origin ? { code: 0, stdout: `origin/${git.origin}\n` } : { code: 1, stdout: '' };
  // check-ignore: nothing ignored.
  return { code: 1, stdout: '' };
};

function setup(
  docs: HostDoc[],
  options: { git?: Git; extra?: string; before?: (request: Request) => void } = {},
) {
  const host = linkHost(docs, [
    { id: 'games', name: 'Minigames', parentId: null, teamId: null },
    { id: 'specs', name: 'Specs', parentId: 'games', teamId: null },
  ]);
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [
      async (request, url) => {
        options.before?.(request);
        return host.route(request, url);
      },
    ],
    files: { '/work/livedoc.toml': toml(options.extra) },
    ...(options.git ? { tool: gitTool(options.git) } : {}),
  });
  return { host, io };
}

async function sync(io: FakeIo, ...args: string[]) {
  const outBefore = io.out().length;
  const code = await run(['sync', ...args], io);
  return { code, out: io.out().slice(outBefore).split('\n').filter(Boolean) };
}

const plan = () => textDoc('d-plan', 'Plan', { folderId: 'games' });
const brief = () => textDoc('d-brief', 'Brief', { folderId: 'games' });
const has = (io: FakeIo, path: string) => io.fileMap.has(path);
const rm = (io: FakeIo, path: string) => {
  io.fileMap.delete(`/work/docs/${path}`);
  io.byteMap.delete(`/work/docs/${path}`);
};
const RECORD = '/work/.livedoc/main/d-plan.json';
const RESTORE = 'restore: livedoc document restore d-plan';

describe('sync deleting a text document file', () => {
  it('moves its document to the Trash and removes its record, outside git', async () => {
    const { io, host } = setup([plan(), brief()]);
    await sync(io);
    rm(io, 'Plan.fodt');
    const { out, code } = await sync(io);
    expect(out).toEqual([
      `- docs/Plan.fodt  "Plan" · deleted here, in the Trash for 30 days · ${RESTORE}`,
      '~ docs/INDEX.md',
      '1 in step · 1 removed',
    ]);
    expect(code).toBe(EXIT.done);
    expect(host.doc('d-plan').state).toBe('trashed');
    expect(has(io, RECORD)).toBe(false);
    expect((await sync(io)).out).toEqual(['1 in step']);
  });

  it('acts on the main git branch: [git] branch, or the remote’s default', async () => {
    const set = setup([plan(), brief()], {
      git: { head: 'trunk' },
      extra: '[git]\nbranch = "trunk"\n',
    });
    await sync(set.io);
    rm(set.io, 'Plan.fodt');
    expect((await sync(set.io)).out[0]).toMatch(/^- docs\/Plan\.fodt {2}"Plan" · deleted here/);
    const origin = setup([plan(), brief()], { git: { head: 'main', origin: 'main' } });
    await sync(origin.io);
    rm(origin.io, 'Plan.fodt');
    expect((await sync(origin.io)).out[0]).toMatch(/^- docs\/Plan\.fodt {2}"Plan" · deleted here/);
  });

  it('holds the delete on another git branch, a detached HEAD, or with no default branch known', async () => {
    const cases: [Git, string][] = [
      [
        { head: 'feature', origin: 'main' },
        '? docs/Plan.fodt: deleted on git branch feature; a delete reaches LiveDoc from main only. Put it back, or delete the document in LiveDoc',
      ],
      [
        { head: null, origin: 'main' },
        '? docs/Plan.fodt: deleted here while HEAD is detached; a delete reaches LiveDoc from the main git branch only. Put it back, or delete the document in LiveDoc',
      ],
      [
        { head: 'feature', origin: null },
        '? docs/Plan.fodt: deleted here; set [git] branch in livedoc.toml: this clone does not know the default branch',
      ],
    ];
    for (const [git, line] of cases) {
      const { io, host } = setup([plan(), brief()], { git });
      await sync(io);
      rm(io, 'Plan.fodt');
      const { out, code } = await sync(io);
      expect(out[0]).toBe(line);
      expect(code).toBe(EXIT.done);
      expect(host.doc('d-plan').state).toBe('live');
      expect(has(io, RECORD)).toBe(true);
    }
  });

  it('writes the file again when LiveDoc changed the document since: an edit outranks a delete', async () => {
    const { io, host } = setup([plan(), brief()]);
    await sync(io);
    rm(io, 'Plan.fodt');
    host.write('d-plan', 'new words');
    const { out } = await sync(io);
    expect(out[0]).toBe(
      '+ docs/Plan.fodt  "Plan" · written again: changed in LiveDoc since · rev 1→2',
    );
    expect(io.fileMap.get('/work/docs/Plan.fodt')?.data).toBe('fodt of Plan: new words');
    expect(host.doc('d-plan').state).toBe('live');
  });

  it('removes a folder its documents all left, and its directory with them', async () => {
    const { io, host } = setup([
      textDoc('d-plan', 'Plan', { folderId: 'specs' }),
      textDoc('d-brief', 'Brief', { folderId: 'specs' }),
      textDoc('d-notes', 'Notes', { folderId: 'games' }),
    ]);
    await sync(io);
    rm(io, 'Specs/Plan.fodt');
    rm(io, 'Specs/Brief.fodt');
    const { out } = await sync(io);
    expect(out.slice(0, 3)).toEqual([
      '- docs/Specs/Brief.fodt  "Brief" · deleted here, in the Trash for 30 days · restore: livedoc document restore d-brief',
      `- docs/Specs/Plan.fodt  "Plan" · deleted here, in the Trash for 30 days · ${RESTORE}`,
      '- docs/Specs/  folder "Specs" · its documents deleted here',
    ]);
    expect(host.folders.some((f) => f.id === 'specs')).toBe(false);
  });

  it('keeps the folder when a delete in it is refused, and says the api’s words', async () => {
    const { io, host } = setup([
      textDoc('d-plan', 'Plan', { folderId: 'specs' }),
      textDoc('d-notes', 'Notes', { folderId: 'games' }),
    ]);
    await sync(io);
    rm(io, 'Specs/Plan.fodt');
    host.refuseDelete = { status: 403, error: 'forbidden' };
    const { out, code } = await sync(io);
    expect(out[0]).toMatch(
      /^\? docs\/Specs\/Plan\.fodt: not deleted: .+; put it back, or delete the document in LiveDoc$/,
    );
    expect(code).toBe(EXIT.rejected);
    expect(host.folders.some((f) => f.id === 'specs')).toBe(true);
    expect(has(io, RECORD)).toBe(true);
  });

  it('reports a folder the api will not delete, or fails to', async () => {
    const { io, host } = setup([
      textDoc('d-plan', 'Plan', { folderId: 'specs' }),
      textDoc('d-notes', 'Notes', { folderId: 'games' }),
    ]);
    await sync(io);
    rm(io, 'Specs/Plan.fodt');
    host.refuseFolderDelete = { status: 403, error: 'forbidden' };
    const refused = await sync(io);
    expect(refused.out[1]).toMatch(/^\? docs\/Specs\/: folder not deleted: .+$/);
    expect(refused.code).toBe(EXIT.rejected);
  });

  it('reports a failure deleting the folder, keeping it', async () => {
    const { io, host } = setup([
      textDoc('d-plan', 'Plan', { folderId: 'specs' }),
      textDoc('d-notes', 'Notes', { folderId: 'games' }),
    ]);
    await sync(io);
    rm(io, 'Specs/Plan.fodt');
    host.refuseFolderDelete = { status: 503, error: 'busy' };
    const failed = await sync(io);
    expect(failed.out[1]).toBe('! docs/Specs/: https://docs.nu failed (HTTP 503); folder kept');
    expect(failed.code).toBe(EXIT.failure);
  });

  it('only loses the record of a document already gone from LiveDoc; a failure keeps everything', async () => {
    const { io, host } = setup([plan(), brief()]);
    await sync(io);
    rm(io, 'Plan.fodt');
    host.refuseDelete = { status: 503, error: 'busy' };
    const failed = await sync(io);
    expect(failed.out[0]).toBe('! "Plan": https://docs.nu failed (HTTP 503); files kept');
    expect(has(io, RECORD)).toBe(true);
    host.refuseDelete = { status: 404, error: 'not_found' };
    const gone = await sync(io);
    expect(gone.out[0]).toMatch(/^- docs\/Plan\.fodt {2}"Plan" · deleted here/);
    expect(has(io, RECORD)).toBe(false);
  });

  it('does nothing at all when no file it wrote is left, saying so at every run', async () => {
    const { io, host } = setup([plan(), brief()]);
    await sync(io);
    rm(io, 'Plan.fodt');
    rm(io, 'Brief.fodt');
    const index = io.fileMap.get('/work/docs/INDEX.md')?.data;
    for (let i = 0; i < 2; i++) {
      const { out, code } = await sync(io);
      expect(out).toEqual([
        '! docs is missing its files: nothing was deleted. Put them back, or delete the documents in LiveDoc',
      ]);
      expect(code).toBe(EXIT.rejected);
    }
    expect(host.docs.every((d) => d.state === 'live')).toBe(true);
    expect(io.fileMap.get('/work/docs/INDEX.md')?.data).toBe(index);
    expect(has(io, '/work/docs/Plan.fodt')).toBe(false);
  });

  it('says what a dry run would delete and deletes nothing', async () => {
    const { io, host } = setup([plan(), brief()]);
    await sync(io);
    rm(io, 'Plan.fodt');
    const { out } = await sync(io, '--dry-run');
    expect(out[0]).toBe(
      `- docs/Plan.fodt  "Plan" · would be deleted here, to the Trash for 30 days`,
    );
    expect(host.doc('d-plan').state).toBe('live');
  });

  it('keeps everything on a network failure, and stops at a refused credential', async () => {
    let fail: 'network' | 401 | null = null;
    const { io, host } = setup([textDoc('d-plan', 'Plan', { folderId: 'specs' }), brief()], {
      before: (request) => {
        if (request.method !== 'DELETE' || fail === null) return;
        if (fail === 'network') throw new TypeError('fetch failed');
      },
    });
    await sync(io);
    rm(io, 'Specs/Plan.fodt');
    fail = 'network';
    expect((await sync(io)).out[0]).toMatch(/^! "Plan": .+; files kept$/);
    expect(host.doc('d-plan').state).toBe('live');
    fail = null;
    host.refuseDelete = { status: 401, error: 'unauthorised' };
    expect((await sync(io)).code).toBe(EXIT.auth);
    host.refuseDelete = null;
    host.refuseFolderDelete = { status: 401, error: 'unauthorised' };
    expect((await sync(io)).code).toBe(EXIT.auth);
  });

  it('keeps a folder whose delete met a network failure', async () => {
    let failFolders = false;
    const { io } = setup([textDoc('d-plan', 'Plan', { folderId: 'specs' }), brief()], {
      before: (request) => {
        if (failFolders && request.method === 'DELETE' && request.url.includes('/folders/'))
          throw new TypeError('fetch failed');
      },
    });
    await sync(io);
    rm(io, 'Specs/Plan.fodt');
    failFolders = true;
    const { out, code } = await sync(io);
    expect(out[1]).toMatch(/^! docs\/Specs\/: .+; folder kept$/);
    expect(code).toBe(EXIT.failure);
  });
});
