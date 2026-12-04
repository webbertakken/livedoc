import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../fixtures';
import { signIn } from './sign-in';

// Text documents in a repository, end to end (docs/specs/027-repositories/native-files.md; agents-and-sync.md
// "Repository sync"; plan 0026 Phase 6): the CLI, built as it ships, syncs a git work tree with a signed-in account's
// folder on the stack. A `.fodt` added is adopted, an edit is folded back, a move and a rename move the document, a
// move with an edit is paired by its text and folded back, and a delete sends the document to the Trash.

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const CORPUS = join(repo, 'packages/text-documents/corpus/merge/written.fodt');

const work = mkdtempSync(join(tmpdir(), 'livedoc-repo-sync-'));
const cli = join(work, 'cli/livedoc.mjs');

test.beforeAll(() => {
  execFileSync('node', ['scripts/build.mjs', '--out', join(work, 'cli')], {
    cwd: join(repo, 'apps/cli'),
    stdio: 'pipe',
  });
});
test.afterAll(() => rmSync(work, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });

// A paragraph added before the body's end: an edit an office app could make.
const withParagraph = (fodt: string, text: string) =>
  fodt.replace('</office:text>', `<text:p>${text}</text:p></office:text>`);

test('a text document adopted, edited, moved, moved with an edit, and deleted through sync', async ({
  context,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const webber = await signIn(context, { baseURL: baseURL!, name: 'Webber Takken' });
  const headers = await webber.apiHeaders();
  const folder = crypto.randomUUID();
  expect(
    (
      await context.request.post('/api/folders', {
        headers,
        data: { id: folder, name: 'Repository docs' },
      })
    ).ok(),
  ).toBe(true);
  const minted = await context.request.post('/api/tokens', { headers, data: { name: 'sync' } });
  const { token } = (await minted.json()) as { token: string };

  const tree = join(work, 'repo');
  mkdirSync(join(tree, 'docs/Specs'), { recursive: true });
  writeFileSync(
    join(tree, 'livedoc.toml'),
    `[covers]\nfolder = "${folder}"\n[mirror]\nlevel = "files"\ndir = "docs"\n[git]\nbranch = "main"\n`,
  );
  git(tree, 'init', '-q', '-b', 'main');
  git(tree, 'config', 'user.email', 'agent@example.org');
  git(tree, 'config', 'user.name', 'Agent');
  // One sync; any exit but 0 fails the test with what it printed.
  const sync = () => {
    const run = spawnSync('node', [cli, 'sync'], {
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
    expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
    return run.stdout;
  };
  const file = (path: string) => readFileSync(join(tree, 'docs', path), 'utf8');
  const documents = async () => {
    const res = await context.request.get('/api/documents', { headers });
    return ((await res.json()) as { documents: { id: string; name: string; folderId: string }[] })
      .documents;
  };
  const folders = async () => {
    const res = await context.request.get('/api/folders', { headers });
    return ((await res.json()) as { folders: { id: string; name: string; parentId: string }[] })
      .folders;
  };

  // Adopted: two files, so a delete later is never a directory gone whole.
  copyFileSync(CORPUS, join(tree, 'docs/Specs/Plan.fodt'));
  copyFileSync(CORPUS, join(tree, 'docs/Brief.fodt'));
  let out = sync();
  expect(out).toContain('+ docs/Specs/Plan.fodt  "Plan" · adopted as a text document');
  expect(out).toContain('+ docs/Brief.fodt  "Brief" · adopted as a text document');
  const specs = (await folders()).find((f) => f.name === 'Specs' && f.parentId === folder)!;
  const plan = (await documents()).find((d) => d.name === 'Plan')!;
  expect(plan.folderId).toBe(specs.id);
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'docs');
  expect(sync()).toContain('2 in step');

  // Folded back: an edit to the file is sent whole.
  writeFileSync(
    join(tree, 'docs/Specs/Plan.fodt'),
    withParagraph(file('Specs/Plan.fodt'), 'Edited here'),
  );
  out = sync();
  expect(out).toMatch(/~ docs\/Specs\/Plan\.fodt {2}"Plan" · from the file · rev \d+→\d+/);
  expect(file('Specs/Plan.fodt')).toContain('Edited here');

  // Moved and renamed: the document follows the file.
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'edit');
  git(tree, 'mv', 'docs/Specs/Plan.fodt', 'docs/Roadmap.fodt');
  out = sync();
  expect(out).toContain('~ docs/Roadmap.fodt  "Roadmap" · moved here from docs/Specs/Plan.fodt');
  expect((await documents()).find((d) => d.id === plan.id)).toMatchObject({
    name: 'Roadmap',
    folderId: folder,
  });

  // Moved with an edit: paired by its text, then folded back.
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'move');
  const edited = withParagraph(file('Roadmap.fodt'), 'Moved and edited');
  git(tree, 'rm', '-q', 'docs/Roadmap.fodt');
  mkdirSync(join(tree, 'docs/Notes'));
  writeFileSync(join(tree, 'docs/Notes/Roadmap.fodt'), edited);
  out = sync();
  expect(out).toContain('~ docs/Notes/Roadmap.fodt  "Roadmap" · moved here from docs/Roadmap.fodt');
  expect(out).toMatch(/~ docs\/Notes\/Roadmap\.fodt {2}"Roadmap" · from the file · rev \d+→\d+/);
  const notes = (await folders()).find((f) => f.name === 'Notes' && f.parentId === folder)!;
  expect((await documents()).find((d) => d.id === plan.id)).toMatchObject({ folderId: notes.id });
  expect(file('Notes/Roadmap.fodt')).toContain('Moved and edited');

  // Deleted: the document goes to the Trash, and the folder it emptied with it.
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'move with an edit');
  git(tree, 'rm', '-q', 'docs/Notes/Roadmap.fodt');
  out = sync();
  expect(out).toContain(
    `- docs/Notes/Roadmap.fodt  "Roadmap" · deleted here, in the Trash for 30 days · restore: livedoc document restore ${plan.id}`,
  );
  expect(out).toContain('- docs/Notes/  folder "Notes" · its documents deleted here');
  expect((await documents()).some((d) => d.id === plan.id)).toBe(false);
  expect((await folders()).some((f) => f.id === notes.id)).toBe(false);
  expect(sync()).toContain('1 in step');
});
