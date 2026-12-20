import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine, PdfOpened } from '../engine-contract';
import { linksPdf, placesPdf, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

// objects.md "Named places": the file's places, its tree and its older `Dests`, the tree winning; a link or a
// bookmark naming one is read as going to it.
let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const pagesOf = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

describe('the file’s named places', () => {
  it('reads the tree’s and the older Dests’, each name once, the tree winning', async () => {
    const [one, two] = pagesOf(await engine.open(placesPdf()));
    logged.length = 0;
    const read = await engine.places();
    expect([...read.places].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { name: 'appendix', page: two!.name, x: null, y: null },
      { name: 'intro', page: one!.name, x: 72, y: 720 },
      { name: 'old', page: two!.name, x: 10, y: 300 },
      { name: 'shared', page: one!.name, x: 0, y: 500 },
    ]);
    // "bad" names no destination, "gone" a page not in the file, the older "shared" a name read before.
    expect(read).toMatchObject({ cut: false, skipped: 3 });
    expect(logged).toContain('[pdf] places-read count=4 skipped=3 cut=false');
  });

  it('reads at most the most asked, and says the file holds more', async () => {
    const reader = new PdfReader(await startReader(readerWasm()));
    reader.open(placesPdf());
    expect(reader.places(4)).toMatchObject({ cut: false });
    const read = reader.places(2);
    expect(read.places).toHaveLength(2);
    expect(read.cut).toBe(true);
    reader.close();
  });

  it('reads none from a file with none', async () => {
    pagesOf(await engine.open(linksPdf()));
    expect(await engine.places()).toEqual({ places: [], cut: false, skipped: 0 });
  });

  it('reads a link naming a place as going to it, by its name in the file', async () => {
    const [one, two] = pagesOf(await engine.open(placesPdf()));
    const links = [...(await engine.links(0))].sort((a, b) => b.rect[3] - a.rect[3]);
    expect(links.map((link) => link.target)).toEqual([
      { kind: 'place', page: one!.name, x: 72, y: 720, place: 'f:intro' },
      { kind: 'place', page: two!.name, x: 10, y: 300, place: 'f:old' },
      { kind: 'place', page: two!.name, x: null, y: null, place: 'f:appendix' },
    ]);
  });

  it('reads a bookmark naming a place as going to it', async () => {
    const [one] = pagesOf(await engine.open(placesPdf()));
    expect((await engine.outline()).items).toEqual([
      {
        id: 'o:15',
        title: 'Intro',
        depth: 0,
        target: { kind: 'place', page: one!.name, x: 72, y: 720, place: 'f:intro' },
        look: { bold: false, italic: false, colour: null },
      },
    ]);
  });

  it('names no place for a link to a page by its own destination', async () => {
    pagesOf(await engine.open(linksPdf()));
    const [toPage] = await engine.links(0);
    expect(toPage!.target).not.toHaveProperty('place');
  });
});
