import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mark, PdfLiveChanges } from '@livedoc/pdf-documents';
import { pageNamesOf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, test } from '../fixtures';
import { signIn } from './sign-in';

// PDF documents in a repository, end to end (docs/specs/035-pdf-documents/files-print-and-sync.md "Repository sync";
// plan 0026 Phase 6): the CLI, built as it ships, syncs a git work tree with a signed-in account's folder on the
// stack. A `.pdf` added is adopted; a mark made in LiveDoc is written into the file by the CLI's own bake; a file
// changed only here becomes the stored file, reason `sync`; both changed is a conflict until `--take file` settles it,
// LiveDoc's bake kept as a previous version.

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const work = mkdtempSync(join(tmpdir(), 'livedoc-repo-pdf-'));
const cli = join(work, 'cli/livedoc.mjs');
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

test.beforeAll(() => {
  execFileSync('node', ['scripts/build.mjs', '--out', join(work, 'cli')], {
    cwd: join(repo, 'apps/cli'),
    stdio: 'pipe',
  });
});
test.afterAll(() => rmSync(work, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });

test('a PDF document adopted, baked, replaced from its file and taken whole through sync', async ({
  context,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const webber = await signIn(context, { baseURL: baseURL!, name: 'Webber Takken' });
  const headers = await webber.apiHeaders();
  const folder = crypto.randomUUID();
  expect(
    (
      await context.request.post('/api/folders', { headers, data: { id: folder, name: 'Deals' } })
    ).ok(),
  ).toBe(true);
  const minted = await context.request.post('/api/tokens', { headers, data: { name: 'sync' } });
  const { token } = (await minted.json()) as { token: string };

  const tree = join(work, 'repo');
  mkdirSync(join(tree, 'docs'), { recursive: true });
  writeFileSync(
    join(tree, 'livedoc.toml'),
    `[covers]\nfolder = "${folder}"\n[mirror]\nlevel = "files"\ndir = "docs"\n[git]\nbranch = "main"\n`,
  );
  git(tree, 'init', '-q', '-b', 'main');
  git(tree, 'config', 'user.email', 'agent@example.org');
  git(tree, 'config', 'user.name', 'Agent');
  const sync = (...args: string[]) => {
    const run = spawnSync('node', [cli, 'sync', ...args], {
      cwd: tree,
      env: {
        ...process.env,
        LIVEDOC_TOKEN: token,
        LIVEDOC_HOST: baseURL!,
        XDG_CONFIG_HOME: join(work, 'config'),
        LIVEDOC_TELEMETRY: '0',
      },
      encoding: 'utf8',
    });
    return { code: run.status, out: `${run.stdout}${run.stderr}` };
  };
  const synced = (...args: string[]) => {
    const run = sync(...args);
    expect(run.code, run.out).toBe(0);
    return run.out;
  };
  const PATH = join(tree, 'docs/Contract.pdf');
  const file = () => new Uint8Array(readFileSync(PATH));
  const commit = (message: string) => {
    git(tree, 'add', '-A');
    git(tree, 'commit', '-q', '-m', message);
  };
  const contract = async () => {
    const res = await context.request.get('/api/documents', { headers });
    const { documents } = (await res.json()) as { documents: { id: string; name: string }[] };
    const id = documents.find((d) => d.name === 'Contract')!.id;
    const doc = await context.request.get(`/api/documents/${id}`, { headers });
    const { document } = (await doc.json()) as { document: { tabs: { id: string }[] } };
    return { id, tabId: document.tabs[0]!.id };
  };
  const stateOf = async ({ id, tabId }: { id: string; tabId: string }) => {
    const res = await context.request.get(`/api/documents/${id}/pdf-documents/${tabId}/state`, {
      headers,
    });
    expect(res.ok()).toBe(true);
    return { stored: res.headers()['x-stored-file']!, state: new Uint8Array(await res.body()) };
  };
  // A mark on the stored file's first page, posted as a person's surface posts a large change: a highlight, or typed
  // words, whose face the CLI takes from the host (files-print-and-sync.md "Repository sync", The mark faces).
  const highlight = async (doc: { id: string; tabId: string }, markId: string, typed = false) => {
    const { stored, state } = await stateOf(doc);
    const bytes = await context.request.get(`/api/documents/${doc.id}/files/${stored}`, {
      headers,
    });
    const pages = await pageNamesOf(new Uint8Array(await bytes.body()));
    const live = PdfLiveChanges.load([state]);
    if (!PdfLiveChanges.stored(live))
      PdfLiveChanges.setStored(live, { blob: stored as never, pages: pages.length });
    const base = {
      id: markId,
      page: pages[0]!,
      opacity: 1,
      author: 'Webber Takken',
      createdAt: Date.now(),
    };
    PdfLiveChanges.addMark(
      live,
      typed
        ? Mark.text({
            ...base,
            rect: [72, 600, 300, 640],
            words: 'Signed off in Lora',
            size: 12,
            font: 'lora',
            colour: '#1d1d1f',
          })!
        : Mark.highlight({
            ...base,
            quads: [[72, 730, 300, 730, 72, 716, 300, 716]],
            text: 'The quick brown fox',
            colour: '#fff3a3',
          })!,
    );
    const update = PdfLiveChanges.encode(live);
    const res = await context.request.post(
      `/api/documents/${doc.id}/pdf-documents/${doc.tabId}/updates`,
      {
        headers: {
          ...headers,
          'Content-Type': 'application/octet-stream',
          'X-Stored-File': stored,
        },
        data: Buffer.from(update),
      },
    );
    expect(res.status(), await res.text()).toBe(204);
  };

  // Adopted, then written as LiveDoc holds it: unchanged, the stored file itself.
  const first = await textPdf(1);
  writeFileSync(PATH, first);
  expect(synced()).toContain('+ docs/Contract.pdf  "Contract" · adopted as a PDF document');
  const doc = await contract();
  expect((await stateOf(doc)).stored).toBe(sha256(first));
  expect(file()).toEqual(first);
  commit('contract');
  expect(synced()).toContain('1 in step');

  // A mark made in LiveDoc: the CLI bakes it into the file, an addition to the stored file.
  await highlight(doc, 'h1');
  expect(synced()).toMatch(/~ docs\/Contract\.pdf {2}"Contract" · rev \d+→\d+/);
  const baked = file();
  expect(baked.byteLength).toBeGreaterThan(first.byteLength);
  expect(baked.subarray(0, first.byteLength)).toEqual(first);
  expect(synced()).toContain('1 in step');
  expect(file()).toEqual(baked);
  commit('marked');

  // Typed words: their face comes from the host, so the file carries them, nothing left out.
  await highlight(doc, 'w1', true);
  const typed = synced();
  expect(typed).toMatch(/~ docs\/Contract\.pdf {2}"Contract" · rev \d+→\d+\n/);
  expect(typed).not.toContain('not in this file');
  expect(file().byteLength).toBeGreaterThan(baked.byteLength);
  const face = await context.request.get('/api/pdf/faces/' + 'f'.repeat(64));
  expect(face.status()).toBe(404);
  commit('typed');

  // Only the file moved: its bytes become the stored file.
  const second = await textPdf(2);
  writeFileSync(PATH, second);
  expect(synced()).toMatch(/~ docs\/Contract\.pdf {2}"Contract" · from the file · rev \d+→\d+/);
  expect((await stateOf(doc)).stored).toBe(sha256(second));
  expect(file()).toEqual(second);
  commit('second');

  // Both moved: a conflict, nothing sent or written; then the file taken whole.
  await highlight(doc, 'h2');
  const third = await textPdf(3);
  writeFileSync(PATH, third);
  const clash = sync();
  expect(clash.out).toContain(
    '! docs/Contract.pdf: changed here and in LiveDoc; nothing sent or written. Keep one whole: livedoc sync --take file docs/Contract.pdf, or --take livedoc docs/Contract.pdf',
  );
  expect((await stateOf(doc)).stored).toBe(sha256(second));
  expect(file()).toEqual(third);
  expect(synced('--take', 'file', 'docs/Contract.pdf')).toMatch(
    /~ docs\/Contract\.pdf {2}"Contract" · from the file · rev \d+→\d+/,
  );
  const taken = await stateOf(doc);
  expect(taken.stored).toBe(sha256(third));
  expect(PdfLiveChanges.marks(PdfLiveChanges.load([taken.state]))).toEqual([]);
  expect(synced()).toContain('1 in step');
});
