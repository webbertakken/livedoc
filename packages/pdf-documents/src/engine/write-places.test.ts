import { PDF, PdfDict } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine, PdfOpened } from '../engine-contract';
import { AddedLink } from '../added-link';
import { AddedName } from '../added-text-box';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { PageName } from '../page-name';
import { boxedPdf, placesPdf, rawPdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

// objects.md "In the file": named places are written as an addition, the catalogue's `Names` `Dests` tree anew; a
// link to a place as `Dest (<name>)`.
let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const pagesOf = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

const baked = async (changes: readonly PdfChange[]) => {
  const doc = PdfLiveChanges.load();
  const made = PdfChangeset.apply(doc, changes);
  if (!made.ok) throw new Error(`refused: ${made.refusal}`);
  logged.length = 0;
  const result = await engine.bake(PdfLiveChanges.encode(doc));
  if (!result.ok) throw new Error(`not baked: ${result.refusal}`);
  return result;
};

const byName = <T extends { name: string }>(places: readonly T[]) =>
  [...places].sort((a, b) => a.name.localeCompare(b.name));

/** The catalogue's tree as written: its names in order, and whether the older `Dests` is still there. */
async function treeOf(bytes: Uint8Array) {
  const pdf = await PDF.load(bytes.slice());
  const catalog = pdf.getCatalog();
  const resolve = (ref: Parameters<typeof pdf.getObject>[0]) => pdf.getObject(ref);
  const names = catalog
    .getDict('Names', resolve)
    ?.getDict('Dests', resolve)
    ?.getArray('Names', resolve);
  return {
    names: (names?.toArray() ?? []).flatMap((item, at) =>
      at % 2 === 0 && 'asString' in item ? [(item as { asString(): string }).asString()] : [],
    ),
    older: catalog.get('Dests') !== undefined,
    tree: catalog.getDict('Names', resolve) instanceof PdfDict,
  };
}

describe('the named places, baked', () => {
  it('writes the places added, at their point or their page’s top left, as an addition', async () => {
    const [one, two] = pagesOf(await engine.open(await textPdf(2)));
    const result = await baked([
      PdfChange.addPlace('n:start', { name: 'Start', page: one!.name, at: null }),
      PdfChange.addPlace('n:later', { name: 'Later', page: two!.name, at: [10, 300] }),
    ]);
    expect(result.kind).toBe('addition');
    expect(logged).toContain('[pdf] places-written count=2 lost=0');
    pagesOf(await engine.open(result.bytes));
    expect(byName((await engine.places()).places)).toEqual([
      { name: 'Later', page: two!.name, x: 10, y: 300 },
      { name: 'Start', page: one!.name, x: 0, y: 792 },
    ]);
    expect((await treeOf(result.bytes)).names).toEqual(['Later', 'Start']);
  });

  it('keeps a renamed place under both names, leaves a deleted one out, and carries the older Dests in', async () => {
    const [one, two] = pagesOf(await engine.open(placesPdf()));
    const result = await baked([
      PdfChange.renamePlace('f:intro', 'Introduction'),
      PdfChange.removePlace('f:appendix'),
    ]);
    expect(result.kind).toBe('addition');
    // "bad" names no destination and "gone" a page not in the file: neither is written.
    expect(logged).toContain('[pdf] places-written count=4 lost=2');
    pagesOf(await engine.open(result.bytes));
    expect(byName((await engine.places()).places)).toEqual([
      { name: 'intro', page: one!.name, x: 72, y: 720 },
      { name: 'Introduction', page: one!.name, x: 72, y: 720 },
      { name: 'old', page: two!.name, x: 10, y: 300 },
      { name: 'shared', page: one!.name, x: 0, y: 500 },
    ]);
    const tree = await treeOf(result.bytes);
    expect(tree).toMatchObject({ older: false, tree: true });
    expect(tree.names).toEqual(['Introduction', 'intro', 'old', 'shared']);
    // The file's links still reach "intro" and "old"; the one naming "appendix" goes nowhere.
    const targets = (await engine.links(0)).map((link) => link.target);
    expect(targets).toEqual([
      expect.objectContaining({ kind: 'place', page: one!.name, x: 72, y: 720 }),
      expect.objectContaining({ kind: 'place', page: two!.name, x: 10, y: 300, place: 'f:old' }),
    ]);
  });

  it('writes the tree into a `Names` the catalogue holds by reference', async () => {
    const [one] = pagesOf(
      await engine.open(
        rawPdf([
          '<< /Type /Catalog /Pages 2 0 R /Names 4 0 R >>',
          '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
          '<< /Dests 5 0 R >>',
          '<< /Names [(first) [3 0 R /Fit]] >>',
        ]),
      ),
    );
    const result = await baked([
      PdfChange.addPlace('n:second', { name: 'second', page: one!.name, at: [1, 2] }),
    ]);
    pagesOf(await engine.open(result.bytes));
    expect((await engine.places()).places.map((place) => place.name)).toEqual(['first', 'second']);
  });

  it('writes nothing of the places where none changed', async () => {
    pagesOf(await engine.open(placesPdf()));
    const result = await baked([
      PdfChange.addLink(
        PageName.ofObject(3),
        AddedName.fresh(),
        AddedLink.of([72, 100, 216, 118], { address: 'https://example.com/' }),
      ),
    ]);
    expect(logged.some((line) => line.startsWith('[pdf] places-written'))).toBe(false);
    expect((await treeOf(result.bytes)).older).toBe(true);
  });

  it('writes no place whose page the file does not hold, counting it lost', async () => {
    pagesOf(await engine.open(await textPdf(1)));
    await baked([
      PdfChange.addPlace('n:lost', { name: 'Lost', page: PageName.ofObject(9_999), at: null }),
    ]);
    expect(logged).toContain('[pdf] places-written count=0 lost=1');
  });

  // live-editing-and-storage.md "The layout": two entries giving one name, the one whose id sorts first keeps it.
  it('writes a name two places give once, the place whose id sorts first keeping it', async () => {
    const [one, two] = pagesOf(await engine.open(await textPdf(2)));
    await baked([
      PdfChange.addPlace('n:b', { name: 'Same', page: two!.name, at: null }),
      PdfChange.addPlace('n:a', { name: 'Same', page: one!.name, at: null }),
    ]);
    expect(logged).toContain('[pdf] places-written count=1 lost=1');
  });

  // objects.md "In the file": a link to a named place as `Dest (<name>)`; one whose place was deleted is not written.
  it('writes a link to a place by its name, read back as going to it, and none to a place deleted', async () => {
    const [one, two] = pagesOf(await engine.open(placesPdf()));
    const link = (bottom: number, place: `n:${string}` | `f:${string}`) =>
      PdfChange.addLink(
        one!.name,
        AddedName.fresh(),
        AddedLink.of([300, bottom, 400, bottom + 18], { place }),
      );
    const result = await baked([
      PdfChange.addPlace('n:end', { name: 'End', page: two!.name, at: [5, 6] }),
      PdfChange.renamePlace('f:old', 'Older'),
      PdfChange.removePlace('f:appendix'),
      link(100, 'n:end'),
      link(200, 'f:old'),
      link(300, 'f:appendix'),
    ]);
    expect(logged).toContain('[pdf] links-written count=2 lost=1');
    pagesOf(await engine.open(result.bytes));
    const added = (await engine.links(0)).filter((read) => read.rect[0] === 300);
    expect(added.map((read) => read.target)).toEqual(
      expect.arrayContaining([
        { kind: 'place', page: two!.name, x: 5, y: 6, place: 'f:End' },
        expect.objectContaining({ kind: 'place', page: two!.name, x: 10, y: 300 }),
      ]),
    );
    expect(added).toHaveLength(2);
  });

  // organising-pages.md "Rotating, cropping and resizing": a page is shown within its crop box, wherever that begins.
  it('puts a place with no point at the top left of what is shown of a cropped page', async () => {
    const [, two] = pagesOf(await engine.open(boxedPdf()));
    const result = await baked([
      PdfChange.addPlace('n:cropped', { name: 'Cropped', page: two!.name, at: null }),
    ]);
    const opened = pagesOf(await engine.open(result.bytes));
    expect(opened).toHaveLength(3);
    const { places } = await engine.places();
    expect(places.find(({ name }) => name === 'Cropped')).toMatchObject({ x: 50, y: 750 });
  });
});
