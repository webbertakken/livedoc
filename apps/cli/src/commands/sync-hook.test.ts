import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, textDoc, type HostDoc } from '../testing/link-host';

// `sync --hook`, the pre-commit hook (docs/specs/027-repositories/repository-link.md "The hooks"): one sync, then
// `git add` of exactly the files it wrote and the records; partial staging refused; never in the way unless a link
// asks `[hooks] block`.

type Git = { unstaged?: string; addFails?: boolean };

function setup(docs: HostDoc[], options: { git?: Git; block?: boolean; env?: object } = {}) {
  const host = linkHost(docs, [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }]);
  const asked: string[] = [];
  const hooks: { before: () => Promise<void> } = { before: async () => {} };
  const io: FakeIo = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN, ...options.env },
    routes: [
      async (request, url) => {
        await hooks.before();
        return host.route(request, url);
      },
    ],
    files: {
      '/work/livedoc.toml': `[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n${options.block ? '[hooks]\nblock = true\n' : ''}`,
    },
    tool: (_command, args) => {
      const ask = args.slice(2);
      asked.push(ask.join(' '));
      if (ask[0] === 'diff') return { code: 0, stdout: options.git?.unstaged ?? '' };
      if (ask[0] === 'add') return { code: options.git?.addFails ? 128 : 0, stdout: '' };
      return { code: 1, stdout: '' };
    },
  });
  return { host, io, asked, hooks };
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
const adds = (asked: string[]) => asked.filter((a) => a.startsWith('add'));

describe('sync --hook', () => {
  it('syncs, then stages exactly the files it wrote and the records', async () => {
    const { io, asked } = setup([plan()]);
    const { code, out } = await sync(io, '--hook');
    expect(code).toBe(EXIT.done);
    expect(out).toEqual(['+ docs/Plan.fodt  "Plan" · rev 1', '~ docs/INDEX.md', '1 written']);
    expect(asked[0]).toBe('diff --name-only -z -- docs .livedoc');
    expect(adds(asked)).toEqual(['add -A -- docs/Plan.fodt docs/INDEX.md .livedoc']);
    // In step: nothing written, the records still staged as they are.
    await sync(io, '--hook');
    expect(adds(asked).at(-1)).toBe('add -A -- .livedoc');
  });

  it('refuses a commit whose link files are staged other than they are, syncing nothing', async () => {
    const { io, host } = setup([plan()], { git: { unstaged: 'docs/Plan.fodt\0' } });
    const { code, err } = await sync(io, '--hook');
    expect(code).toBe(EXIT.rejected);
    expect(err).toContain(
      'docs/Plan.fodt: staged differs from the file; git add docs/Plan.fodt, then commit',
    );
    expect(host.asked.some((a) => a.includes('/text-documents/'))).toBe(false);
  });

  it('refuses a commit with its own index', async () => {
    const { io } = setup([plan()], { env: { GIT_INDEX_FILE: '/tmp/index' } });
    const { code, err } = await sync(io, '--hook');
    expect(code).toBe(EXIT.rejected);
    expect(err).toContain(
      "this commit has its own index; git add the link's files, then commit without -o",
    );
  });

  it('acts on nothing past its budget, and lets the commit through unless the link blocks', async () => {
    for (const block of [false, true]) {
      const { io, hooks } = setup([plan()], { block });
      hooks.before = async () => {
        await io.advance(3_000);
      };
      const { code, out } = await sync(io, '--hook');
      expect(out).toEqual([
        'livedoc: the commit carries the files as they were (LiveDoc took longer than 5 s)',
      ]);
      expect(code).toBe(block ? EXIT.failure : EXIT.done);
      expect(io.fileMap.has('/work/docs/Plan.fodt')).toBe(false);
    }
  });

  it('lets the commit through when LiveDoc fails a document, unless the link blocks', async () => {
    for (const block of [false, true]) {
      const { io } = setup([{ ...plan(), state: 503 }], { block });
      const { code, out } = await sync(io, '--hook');
      expect(out[0]).toMatch(/^! "Plan": .+; files kept$/);
      expect(code).toBe(block ? EXIT.failure : EXIT.done);
    }
  });

  it('lets the commit through signed out, or with LiveDoc out of reach, unless the link blocks', async () => {
    const signedOut = setup([plan()], { env: { LIVEDOC_TOKEN: '' } });
    const out = await sync(signedOut.io, '--hook');
    expect(out.code).toBe(EXIT.done);
    expect(out.err).toMatch(
      /^livedoc: the commit carries the files as they were \(not signed in to .+\)\n$/,
    );
    const blocked = setup([plan()], { env: { LIVEDOC_TOKEN: '' }, block: true });
    expect((await sync(blocked.io, '--hook')).code).toBe(EXIT.auth);
    // Without --hook, signed out fails as it always did.
    expect((await sync(signedOut.io)).code).toBe(EXIT.auth);
  });

  it('says when git refused to stage what it wrote', async () => {
    const { io } = setup([plan()], { git: { addFails: true } });
    const { out } = await sync(io, '--hook');
    expect(out).toContain('! git add refused the files this sync wrote; stage them, then commit');
  });

  it('syncs every link below the work tree’s top, where git runs it', async () => {
    const { io, asked } = setup([plan()]);
    const toml = io.fileMap.get('/work/livedoc.toml')!;
    io.fileMap.delete('/work/livedoc.toml');
    io.fileMap.set('/work/handbook/livedoc.toml', toml);
    const { code, out } = await sync(io, '--hook');
    expect(code).toBe(EXIT.done);
    expect(out[0]).toBe('+ handbook/docs/Plan.fodt  "Plan" · rev 1');
    expect(adds(asked)).toEqual(['add -A -- docs/Plan.fodt docs/INDEX.md .livedoc']);
    expect(io.fileMap.has('/work/handbook/docs/Plan.fodt')).toBe(true);
  });

  it('takes no other mode', async () => {
    const { io } = setup([plan()]);
    for (const mode of ['--dry-run', '--watch', '--take'])
      expect(
        (await sync(io, '--hook', mode, ...(mode === '--take' ? ['file', 'docs/x'] : []))).code,
      ).toBe(EXIT.usage);
  });
});
