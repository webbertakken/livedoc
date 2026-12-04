import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '../fixtures';
import { signIn } from './sign-in';

// Spreadsheets in a repository, end to end (docs/specs/027-repositories/native-files.md "A spreadsheet's form", "A
// spreadsheet"; plan 0026 Phase 6): the CLI, built as it ships, syncs a git work tree with a signed-in account's
// folder on the stack. A `.fods` added is adopted, a change made only in the file replaces the sheets, a change made
// on both sides merges by cells, a cell both changed keeps LiveDoc's with the file's noted on it, and `--take file`
// settles a file whole.

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const work = mkdtempSync(join(tmpdir(), 'livedoc-repo-sheets-'));
const cli = join(work, 'cli/livedoc.mjs');

test.beforeAll(() => {
  execFileSync('node', ['scripts/build.mjs', '--out', join(work, 'cli')], {
    cwd: join(repo, 'apps/cli'),
    stdio: 'pipe',
  });
});
test.afterAll(() => rmSync(work, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });

// A flat ODF spreadsheet as an office app writes one: sheet "Data", text cells.
const fods = (rows: string[][]) =>
  `<?xml version="1.0"?><office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" ` +
  `xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ` +
  `xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3" ` +
  `office:mimetype="application/vnd.oasis.opendocument.spreadsheet"><office:body><office:spreadsheet>` +
  `<table:table table:name="Data">${rows
    .map(
      (row) =>
        `<table:table-row>${row
          .map(
            (v) =>
              `<table:table-cell office:value-type="string"><text:p>${v}</text:p></table:table-cell>`,
          )
          .join('')}</table:table-row>`,
    )
    .join('')}</table:table></office:spreadsheet></office:body></office:document>`;

type Cell = { r: string; c: string; i?: { s?: string; n?: number }; n?: string };
type Sheet = {
  id: string;
  title: string;
  layout: { rows: string[]; cols: string[] };
  cells: Cell[];
};

test('a spreadsheet adopted, replaced from its file, merged by cells, and taken whole through sync', async ({
  context,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const webber = await signIn(context, { baseURL: baseURL!, name: 'Webber Takken' });
  const headers = await webber.apiHeaders();
  const folder = crypto.randomUUID();
  expect(
    (
      await context.request.post('/api/folders', { headers, data: { id: folder, name: 'Books' } })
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
  const PATH = join(tree, 'docs/Budget.fods');
  const file = () => readFileSync(PATH, 'utf8');
  const edit = (from: string, to: string) => {
    expect(file()).toContain(`<text:p>${from}</text:p>`);
    writeFileSync(PATH, file().replace(`<text:p>${from}</text:p>`, `<text:p>${to}</text:p>`));
  };
  const commit = (message: string) => {
    git(tree, 'add', '-A');
    git(tree, 'commit', '-q', '-m', message);
  };
  const budgetId = async () => {
    const res = await context.request.get('/api/documents', { headers });
    const { documents } = (await res.json()) as { documents: { id: string; name: string }[] };
    return documents.find((d) => d.name === 'Budget')!.id;
  };
  const sheetOf = async (id: string) => {
    const res = await context.request.get(`/api/documents/${id}/sheets`, { headers });
    return ((await res.json()) as { sheets: Sheet[] }).sheets[0]!;
  };
  const texts = (sheet: Sheet) => sheet.cells.map((c) => c.i?.s).filter(Boolean);
  // A cell typed in LiveDoc, by its place: as a person's write.
  const typeIn = async (id: string, row: number, col: number, text: string) => {
    const sheet = await sheetOf(id);
    const write = {
      kind: 'cells',
      cells: [{ r: sheet.layout.rows[row], c: sheet.layout.cols[col], i: { s: text } }],
    };
    const res = await context.request.post(`/api/documents/${id}/sheets/${sheet.id}/changesets`, {
      headers,
      data: { writes: [write] },
    });
    expect(res.ok(), await res.text()).toBe(true);
  };

  // Adopted, then written as LiveDoc downloads it.
  writeFileSync(
    PATH,
    fods([
      ['Item', 'Cost'],
      ['Tea', 'Three'],
    ]),
  );
  expect(synced()).toContain('+ docs/Budget.fods  "Budget" · adopted as a spreadsheet');
  const id = await budgetId();
  expect(texts(await sheetOf(id))).toEqual(expect.arrayContaining(['Item', 'Tea', 'Three']));
  commit('budget');
  expect(synced()).toContain('1 in step');

  // Only the file moved: its sheets replace the spreadsheet's.
  edit('Tea', 'Coffee');
  expect(synced()).toMatch(/~ docs\/Budget\.fods {2}"Budget" · from the file · rev \d+→\d+/);
  expect(texts(await sheetOf(id))).toContain('Coffee');
  commit('coffee');

  // Both moved, different cells: merged, then written as LiveDoc holds it.
  await typeIn(id, 1, 1, 'Four');
  edit('Coffee', 'Cocoa');
  expect(synced()).toMatch(/~ docs\/Budget\.fods {2}"Budget" · merged from the file · rev \d+→\d+/);
  expect(texts(await sheetOf(id))).toEqual(expect.arrayContaining(['Cocoa', 'Four']));
  expect(file()).toContain('<text:p>Four</text:p>');
  commit('cocoa');

  // Both changed one cell: LiveDoc's kept, the file's noted on it.
  await typeIn(id, 1, 0, 'Juice');
  edit('Cocoa', 'Milk');
  const clash = synced();
  expect(clash).toContain(
    "? docs/Budget.fods: Data!A2 changed here and in LiveDoc; LiveDoc's kept, the file's noted on it",
  );
  const noted = await sheetOf(id);
  expect(texts(noted)).toContain('Juice');
  expect(noted.cells.find((c) => c.i?.s === 'Juice')?.n).toBe(
    'Not applied from docs/Budget.fods: Milk',
  );
  commit('juice');

  // Taken whole: the file wins.
  await typeIn(id, 0, 0, 'Thing');
  edit('Juice', 'Water');
  expect(synced('--take', 'file', 'docs/Budget.fods')).toMatch(
    /~ docs\/Budget\.fods {2}"Budget" · from the file · rev \d+→\d+/,
  );
  expect(texts(await sheetOf(id))).toEqual(expect.arrayContaining(['Item', 'Water']));
  expect(texts(await sheetOf(id))).not.toContain('Thing');
  expect(synced()).toContain('1 in step');
});
