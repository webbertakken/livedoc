import { describe, expect, it } from 'vitest';
import { FILE_TAB_MAX_BYTES } from '@livedoc/document';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { linkHost, textDoc, type HostDoc } from '../testing/link-host';

// `sync` adopting files (docs/specs/027-repositories/native-files.md "Adopting files"; agents-and-sync.md
// "Repository sync"): a `.fodt`, `.odt` or `.docx` added under the link's directory becomes a text document in the
// folder its directories name, and its file is rewritten as the document downloads, with its record.

const folders = [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }];
const toml = (extra = '') =>
  `[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n${extra}`;
const FODT = '<?xml version="1.0"?><office:document>Plan words</office:document>';
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 9, 9]);

type Setup = {
  docs?: HostDoc[];
  files?: Record<string, string>;
  bytes?: Record<string, Uint8Array>;
  links?: Record<string, string>;
  toml?: string;
  tool?: (command: string, args: readonly string[]) => { code: number; stdout: string } | null;
};

function setup(over: Setup = {}) {
  const host = linkHost(over.docs ?? [], [...folders]);
  // Runs before each request the host answers: a person saving files while the pass reads LiveDoc.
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
    files: { '/work/livedoc.toml': over.toml ?? toml(), ...over.files },
    ...(over.bytes ? { bytes: over.bytes } : {}),
    ...(over.links ? { links: over.links } : {}),
    ...(over.tool ? { tool: over.tool } : {}),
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
const made = (host: ReturnType<typeof linkHost>) => host.asked.filter((a) => a.startsWith('POST'));

describe('sync adopting files', () => {
  it('adopts a .fodt into the folder its directory names, made once, and rewrites it with its record', async () => {
    const { io, host } = setup({
      files: { '/work/docs/Specs/Plan.fodt': FODT, '/work/docs/Specs/Brief.fodt': FODT },
    });
    const first = await sync(io);
    expect(first.out).toEqual([
      '+ docs/Specs/Brief.fodt  "Brief" · adopted as a text document',
      '+ docs/Specs/Plan.fodt  "Plan" · adopted as a text document',
      '~ docs/INDEX.md',
      '2 written',
    ]);
    expect(first.code).toBe(EXIT.done);
    expect(made(host)).toEqual(['POST /folders', 'POST /documents', 'POST /documents']);
    const specs = host.folders.find((f) => f.name === 'Specs')!;
    expect(specs.parentId).toBe('games');
    const plan = host.docs.find((d) => d.name === 'Plan')!;
    expect(plan.folderId).toBe(specs.id);
    expect(file(io, '/work/docs/Specs/Plan.fodt')).toBe(`fodt of Plan: ${FODT}`);
    const record = JSON.parse(file(io, `/work/.livedoc/main/${plan.id}.json`)!) as SyncRecord;
    expect(record).toEqual({
      path: 'Specs/Plan.fodt',
      document: plan.id,
      tab: plan.tabs[0]!.id,
      rev: 1,
      hash: await SyncRecord.hashOf(new TextEncoder().encode(`fodt of Plan: ${FODT}`)),
    });
    const second = await sync(io);
    expect(second.out.at(-1)).toBe('2 in step');
    expect(made(host)).toHaveLength(3);
  });

  it('writes a package in the link’s form: a .odt under the flat form becomes its .fodt', async () => {
    const { io, host } = setup({
      bytes: { '/work/docs/Old.odt': ZIP, '/work/docs/Word.docx': ZIP },
    });
    const { out } = await sync(io);
    expect(out.slice(0, 2)).toEqual([
      '+ docs/Old.odt → docs/Old.fodt  "Old" · adopted as a text document',
      '+ docs/Word.docx  "Word" · adopted as a text document',
    ]);
    expect(io.fileMap.has('/work/docs/Old.odt')).toBe(false);
    expect(file(io, '/work/docs/Old.fodt')).toMatch(/^fodt of Old: /);
    expect(file(io, '/work/docs/Word.docx')).toMatch(/^docx of Word: /);
    expect(host.docs.find((d) => d.name === 'Word')!.tabs[0]!.format).toBe('ooxml');
  });

  it('says what a dry run would adopt and makes nothing', async () => {
    const { io, host } = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    const { out } = await sync(io, '--dry-run');
    expect(out[0]).toBe('+ docs/Plan.fodt  "Plan" · would be adopted as a text document');
    expect(made(host)).toEqual([]);
    expect(file(io, '/work/docs/Plan.fodt')).toBe(FODT);
  });

  it('reports the api’s refusal in its words and leaves the file', async () => {
    const { io, host } = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    host.refuseCreate = { status: 400, error: 'package_encrypted' };
    const { out, code } = await sync(io);
    expect(out[0]).toBe(
      '? docs/Plan.fodt: not adopted: This file is protected by a password. Remove the password, then open it again.',
    );
    expect(out.at(-1)).toBe('1 refused');
    expect(code).toBe(EXIT.rejected);
    expect(file(io, '/work/docs/Plan.fodt')).toBe(FODT);
    host.refuseCreate = { status: 403, error: 'forbidden' };
    io.fileMap.set('/work/docs/New/A.fodt', { data: FODT, mode: 0o644 });
    expect((await sync(io)).out).toContain('? docs/New/A.fodt: not adopted: refused: forbidden');
  });

  it('keeps the file when the api fails, and stops the pass on a refused credential', async () => {
    const { io, host } = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    host.refuseCreate = { status: 503, error: 'busy' };
    const failed = await sync(io);
    expect(failed.out[0]).toMatch(/^! docs\/Plan\.fodt: not adopted: .+; files kept$/);
    expect(failed.code).toBe(EXIT.failure);
    host.refuseCreate = { status: 401, error: 'unauthorized' };
    expect((await sync(io)).code).toBe(EXIT.auth);
    expect(file(io, '/work/docs/Plan.fodt')).toBe(FODT);
  });

  it('leaves a document made but its file kept when reading it back fails', async () => {
    const { io, host, hooks } = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    hooks.before = async (request, url) => {
      if (request.method === 'GET' && /\/tabs\//.test(url.pathname))
        host.docs.at(-1)!.tabs[0]!.failTab = 503;
    };
    const { out, code } = await sync(io);
    expect(out[0]).toMatch(/^! docs\/Plan\.fodt: not adopted: .+; files kept$/);
    expect(code).toBe(EXIT.failure);
    expect(file(io, '/work/docs/Plan.fodt')).toBe(FODT);
  });

  it('never writes over a file changed while the pass ran', async () => {
    const before = setup({
      docs: [textDoc('d-a', 'A', { folderId: 'games' })],
      files: { '/work/docs/Plan.fodt': FODT },
    });
    // Saved after the survey read it, before the pass adopts it.
    before.hooks.before = async (_request, url) => {
      if (url.pathname.endsWith('/text-documents/d-a-w/file'))
        before.io.fileMap.set('/work/docs/Plan.fodt', { data: `${FODT} more`, mode: 0o644 });
    };
    const early = await sync(before.io);
    expect(early.out).toContain(
      '? docs/Plan.fodt: changed while the sync read it; not adopted, judged again at the next sync',
    );
    expect(made(before.host)).toEqual([]);

    const after = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    // Saved once the document is made, before its file is written.
    let posted = false;
    after.hooks.before = async (request) => {
      if (request.method === 'POST') posted = true;
      else if (posted)
        after.io.fileMap.set('/work/docs/Plan.fodt', { data: `${FODT} more`, mode: 0o644 });
    };
    const late = await sync(after.io);
    expect(late.out[0]).toMatch(/^! docs\/Plan\.fodt: changed here and in LiveDoc/);
    expect(file(after.io, '/work/docs/Plan.fodt')).toBe(`${FODT} more`);
  });

  it('ignores generated files, dotfiles, git’s ignores and `ignore` globs in silence, and reports the rest', async () => {
    const big = '/work/docs/Huge.docx';
    const { io, host } = setup({
      toml: toml('ignore = ["drafts/**"]\n'),
      files: {
        '/work/docs/.hidden.fodt': FODT,
        '/work/docs/drafts/D.fodt': FODT,
        '/work/docs/build/B.fodt': FODT,
        '/work/docs/a.livedoc.md': '# outline',
        '/work/docs/Old/orphan.md': '> Generated by `livedoc sync` from LiveDoc\n',
        '/work/docs/Pointer.docx': 'version https://git-lfs.github.com/spec/v1\noid sha256:x\n',
        [big]: 'x',
        '/work/docs/README.md': '# Read me',
        '/work/docs/photo.png': 'p'.repeat(2_000),
      },
      links: { '/work/docs/Linked.odt': '/elsewhere/x.odt' },
      tool: (command, args) =>
        command === 'git' && args.includes('check-ignore')
          ? { code: 0, stdout: 'build/B.fodt\0' }
          : null,
    });
    const size = io.files.size;
    io.files.size = async (path) => (path === big ? FILE_TAB_MAX_BYTES + 1 : size(path));
    const { out, code } = await sync(io);
    expect(out).toEqual([
      '? docs/Huge.docx: over 100 MB; not adopted',
      '? docs/Linked.odt: a symbolic link, never followed; not adopted',
      '? docs/Pointer.docx: a Git LFS pointer; not adopted',
      '? 2 files not adopted: pages, PDFs and file documents are not adopted by this version',
      '~ docs/INDEX.md',
      'nothing to do',
    ]);
    expect(code).toBe(EXIT.done);
    expect(made(host)).toEqual([]);
  });

  it('counts every file in one line when the link covers no folder', async () => {
    const { io, host } = setup({
      toml: '[covers]\ndocuments = ["d-a"]\n[mirror]\nlevel = "files"\ndir = "docs"\n',
      docs: [textDoc('d-a', 'A')],
      files: { '/work/docs/Plan.fodt': FODT },
    });
    const { out } = await sync(io);
    expect(out).toContain('? 1 file not adopted: the link covers no folder this account can read');
    expect(made(host)).toEqual([]);
  });

  it('adopts nothing at `index`, nor in a pass `--watch` narrows', async () => {
    const { io, host } = setup({
      toml: '[covers]\nfolder = "games"\n[mirror]\nlevel = "index"\ndir = "docs"\n',
      files: { '/work/docs/Plan.fodt': FODT },
    });
    await sync(io);
    expect(made(host)).toEqual([]);
  });

  it('lists a file to adopt as local-new in `link status`', async () => {
    const { io } = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    await run(['link', 'status'], io);
    expect(io.out()).toMatch(/local-new\s.*docs\/Plan\.fodt/);
  });
});

describe('sync adopting files, further', () => {
  it('keeps the file when the api cannot be reached', async () => {
    const { io, hooks } = setup({ files: { '/work/docs/Plan.fodt': FODT } });
    hooks.before = async (request) => {
      if (request.method === 'POST') throw new TypeError('fetch failed');
    };
    const { out, code } = await sync(io);
    expect(out[0]).toMatch(/^! docs\/Plan\.fodt: not adopted: .+; files kept$/);
    expect(code).toBe(EXIT.failure);
  });

  it('makes folders and documents in a team’s covered folder', async () => {
    const host = linkHost(
      [],
      [{ id: 'arch', name: 'Architecture', parentId: null, teamId: 'team-1' }],
      [{ id: 'team-1', name: 'Platform' }],
    );
    const io = fakeIo({
      env: { LIVEDOC_TOKEN: TOKEN },
      routes: [host.route],
      files: {
        '/work/livedoc.toml':
          '[covers]\nfolder = "arch"\n[mirror]\nlevel = "files"\ndir = "docs"\n',
        '/work/docs/Specs/Plan.fodt': FODT,
      },
    });
    expect((await sync(io)).out[0]).toBe(
      '+ docs/Specs/Plan.fodt  "Plan" · adopted as a text document',
    );
    expect(host.folders.find((f) => f.name === 'Specs')).toMatchObject({
      parentId: 'arch',
      teamId: 'team-1',
    });
    expect(host.docs[0]).toMatchObject({ name: 'Plan', teamId: 'team-1' });
  });

  it('renames an upper-case extension in place, and reads a file too large to be an LFS pointer', async () => {
    const long = `${FODT}${' '.repeat(2_000)}`;
    const { io } = setup({ files: { '/work/docs/Plan.FODT': long } });
    expect((await sync(io)).out[0]).toBe(
      '+ docs/Plan.FODT → docs/Plan.fodt  "Plan" · adopted as a text document',
    );
    expect(io.fileMap.has('/work/docs/Plan.FODT')).toBe(false);
    expect(file(io, '/work/docs/Plan.fodt')).toBe(`fodt of Plan: ${long}`);
  });
});

describe('sync adopting files, gone meanwhile', () => {
  it('adopts nothing of a file removed after the survey read it', async () => {
    const { io, host, hooks } = setup({
      docs: [textDoc('d-a', 'A', { folderId: 'games' })],
      files: { '/work/docs/Plan.fodt': FODT },
    });
    hooks.before = async (_request, url) => {
      if (url.pathname.endsWith('/text-documents/d-a-w/file'))
        io.fileMap.delete('/work/docs/Plan.fodt');
    };
    expect((await sync(io)).out).toContain(
      '? docs/Plan.fodt: changed while the sync read it; not adopted, judged again at the next sync',
    );
    expect(made(host)).toEqual([]);
  });

  it('passes over a file removed between the walk and its read', async () => {
    const holder: { io?: FakeIo } = {};
    const { io, host } = setup({
      files: { '/work/docs/Plan.fodt': FODT },
      tool: (_command, args) => {
        if (args.includes('check-ignore')) holder.io!.fileMap.delete('/work/docs/Plan.fodt');
        return null;
      },
    });
    holder.io = io;
    expect((await sync(io)).out).toEqual(['~ docs/INDEX.md', 'nothing to do']);
    expect(made(host)).toEqual([]);
  });
});
