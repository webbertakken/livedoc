import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { hostDoc, linkHost, textDoc, type HostDoc, type HostFolder } from '../testing/link-host';

// Folder directories by name (docs/specs/027-repositories/native-files.md "Names and paths"; repository-link.md
// "The mirror file", RL7): a folder is a directory of its own name; mirror files in the slugged directories of
// before move once, by themselves; a folder that cannot be a directory holds its documents back, said so.

const base: HostFolder[] = [
  { id: 'games', name: 'Minigames', parentId: null, teamId: null },
  { id: 'screens', name: 'Screens & Menus', parentId: 'games', teamId: null },
];

function setup(docs: HostDoc[], folders: HostFolder[] = base) {
  const host = linkHost(docs, [...folders]);
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [host.route],
    files: { '/work/livedoc.toml': '[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\n' },
  });
  return { host, io };
}

async function sync(io: FakeIo, ...args: string[]) {
  const before = io.out().length;
  const code = await run(['sync', ...args], io);
  return { code, out: io.out().slice(before).split('\n').filter(Boolean) };
}

const home = () => hostDoc('d-home', 'Home screen', { folderId: 'screens' });
const NAMED = '/work/diagrams/Screens & Menus/home-screen.livedoc.json';
const SLUGGED = '/work/diagrams/screens-menus/home-screen.livedoc.json';

// A mirror file and its outline as a sync wrote them into the slugged directory of before.
async function intoSluggedDirectory(io: FakeIo) {
  await io.files.move(NAMED, SLUGGED);
  await io.files.move(
    NAMED.replace('.livedoc.json', '.md'),
    SLUGGED.replace('.livedoc.json', '.md'),
  );
}

describe('folder directories by name', () => {
  it('writes each document under its folders’ own names', async () => {
    const { io } = setup([home()]);
    await sync(io);
    expect(io.fileMap.has(NAMED)).toBe(true);
  });

  it('moves a mirror file out of its slugged directory once, by itself, keeping its record', async () => {
    const { io } = setup([home()]);
    await sync(io);
    const written = io.fileMap.get(NAMED)!.data;
    await intoSluggedDirectory(io);
    expect((await sync(io, '--dry-run')).out).toEqual([
      '» would move 1 mirror file to folder-named directories',
      '1 in step',
      'dry run: nothing written',
    ]);
    expect((await sync(io)).out).toEqual([
      '» moved 1 mirror file to folder-named directories',
      '1 in step',
    ]);
    // The same bytes, sync data and all, and in step from then on: nothing was written again.
    expect(io.fileMap.get(NAMED)!.data).toBe(written);
    expect(io.fileMap.has(SLUGGED)).toBe(false);
    expect(io.fileMap.has(NAMED.replace('.livedoc.json', '.md'))).toBe(true);
    expect((await sync(io)).out).toEqual(['1 in step']);
  });

  it('says two moves in one line', async () => {
    const { io } = setup([home(), hostDoc('d-menu', 'Menu', { folderId: 'screens' })]);
    await sync(io);
    await intoSluggedDirectory(io);
    const menu = '/work/diagrams/Screens & Menus/menu.livedoc.json';
    await io.files.move(menu, '/work/diagrams/screens-menus/menu.livedoc.json');
    expect((await sync(io)).out).toEqual([
      '» moved 2 mirror files to folder-named directories',
      '2 in step',
    ]);
  });

  it('moves nothing by itself while the covered folder cannot be read', async () => {
    const { host, io } = setup([home()]);
    await sync(io);
    await intoSluggedDirectory(io);
    host.folders.splice(0);
    const out = await sync(io);
    expect(out.out[0]).toMatch(
      /would move to diagrams\/home-screen\.livedoc\.json: livedoc sync --relocate$/,
    );
    expect(io.fileMap.has(SLUGGED)).toBe(true);
  });

  it('still asks --relocate for a document renamed since', async () => {
    const { host, io } = setup([home(), hostDoc('d-top', 'Top', { folderId: 'games' })]);
    await sync(io);
    host.doc('d-top').name = 'Summit';
    host.doc('d-home').name = 'Start screen';
    const out = await sync(io);
    expect(out.out).toContain(
      '» diagrams/Screens & Menus/home-screen.livedoc.json would move to diagrams/Screens & Menus/start-screen.livedoc.json: livedoc sync --relocate',
    );
    expect(out.out).toContain(
      '» diagrams/top.livedoc.json would move to diagrams/summit.livedoc.json: livedoc sync --relocate',
    );
  });

  it('holds back every document below a folder that cannot be a directory, leaving its files where they are', async () => {
    const folders: HostFolder[] = [
      ...base,
      { id: 'q3', name: 'Q3: plans', parentId: 'games', teamId: null },
    ];
    const { io } = setup(
      [
        hostDoc('d-board', 'Board', { folderId: 'q3' }),
        textDoc('d-plan', 'Plan', { folderId: 'q3' }),
      ],
      folders,
    );
    const out = await sync(io);
    expect(out.code).toBe(EXIT.rejected);
    expect(out.out).toEqual([
      '! "Board": not synced, its folder "Q3: plans" can’t be a directory: remove :',
      '! "Plan": not synced, its folder "Q3: plans" can’t be a directory: remove :',
      '~ diagrams/INDEX.md',
      '2 refused',
    ]);
    expect([...io.fileMap.keys()].filter((p) => p.includes('Q3'))).toEqual([]);
  });

  it('lets the first of two colliding folders keep the directory, holding back the other’s documents', async () => {
    const folders: HostFolder[] = [
      ...base,
      { id: 'n1', name: 'Notes', parentId: 'games', teamId: null },
      { id: 'n2', name: 'notes', parentId: 'games', teamId: null },
    ];
    const { io } = setup(
      [hostDoc('d-a', 'A', { folderId: 'n1' }), hostDoc('d-b', 'B', { folderId: 'n2' })],
      folders,
    );
    const out = await sync(io);
    expect(out.out).toContain(
      '! "B": not synced, its folder "notes" can’t be a directory: Notes holds that directory; rename one',
    );
    expect(io.fileMap.has('/work/diagrams/Notes/a.livedoc.json')).toBe(true);
  });
});
