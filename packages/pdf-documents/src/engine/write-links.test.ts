import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine, PdfOpened } from '../engine-contract';
import { AddedLink } from '../added-link';
import { AddedName } from '../added-text-box';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { PageName } from '../page-name';
import { boxedPdf, linksPdf, readerWasm, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

// objects.md "In the file": a link added in Editing is written as a `Link` annotation, an addition.
let engine: PdfEngine;
const logged: string[] = [];
let stored: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  stored = await textPdf(2);
});

const pagesOf = (result: PdfOpened) => {
  if (!result.ok) throw new Error('the fixture did not open');
  return result.pages;
};

describe('the links added in Editing, baked', () => {
  it('writes a link to a page and one to an address as the file’s own links, as an addition', async () => {
    const pages = pagesOf(await engine.open(stored));
    const doc = PdfLiveChanges.load();
    logged.length = 0;
    PdfChangeset.apply(doc, [
      PdfChange.addLink(
        pages[0]!.name,
        AddedName.fresh(),
        AddedLink.of([72, 700, 216, 718], { page: pages[1]!.name }),
      ),
      PdfChange.addLink(
        pages[0]!.name,
        AddedName.fresh(),
        AddedLink.of([72, 600, 216, 618], { address: 'https://example.com/a' }),
      ),
    ]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    expect(baked.kind).toBe('addition');
    expect(logged).toContain('[pdf] links-written count=2 lost=0');

    const reopened = pagesOf(await engine.open(baked.bytes));
    const links = await engine.links(0);
    expect(links).toHaveLength(2);
    const byTop = [...links].sort((a, b) => b.rect[3] - a.rect[3]);
    expect(byTop[0]!.rect.map(Math.round)).toEqual([72, 700, 216, 718]);
    expect(byTop[0]!.target).toMatchObject({ kind: 'place', page: reopened[1]!.name });
    expect(byTop[1]!.target).toEqual({ kind: 'address', address: 'https://example.com/a' });
  });

  // organising-pages.md "Rotating, cropping and resizing": a page is shown within its crop box, wherever that begins.
  it('leads to the top left of what is shown of a cropped page', async () => {
    const [one, two] = pagesOf(await engine.open(boxedPdf()));
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      PdfChange.addLink(
        one!.name,
        AddedName.fresh(),
        AddedLink.of([72, 700, 216, 718], { page: two!.name }),
      ),
    ]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    pagesOf(await engine.open(baked.bytes));
    const [link] = await engine.links(0);
    expect(link!.target).toMatchObject({ kind: 'place', page: two!.name, x: 50, y: 750 });
  });

  it('writes no link whose page the file does not hold, counting it lost', async () => {
    pagesOf(await engine.open(stored));
    const doc = PdfLiveChanges.load();
    logged.length = 0;
    PdfChangeset.apply(doc, [
      PdfChange.addLink(
        PageName.ofObject(9_999),
        AddedName.fresh(),
        AddedLink.of([72, 700, 216, 718], { address: 'https://example.com/' }),
      ),
    ]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    expect(logged).toContain('[pdf] links-written count=0 lost=1');
  });

  // objects.md "Links": a file's link changed is deleted and added anew in its place; one deleted is gone.
  it('takes out a link of the file deleted, and writes the one put in its place', async () => {
    const pages = pagesOf(await engine.open(linksPdf()));
    const [toPage, toAddress] = await engine.links(0);
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      PdfChange.removeFromFile(toPage!.id!, 'link'),
      PdfChange.addLink(
        pages[0]!.name,
        AddedName.fresh(),
        AddedLink.of([...toPage!.rect], { address: 'https://example.com/instead' }),
      ),
      PdfChange.removeFromFile(toAddress!.id!, 'link'),
    ]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    expect(baked.kind).toBe('addition');
    pagesOf(await engine.open(baked.bytes));
    const after = await engine.links(0);
    expect(after).toHaveLength(4);
    expect(after.map((link) => link.target)).toContainEqual({
      kind: 'address',
      address: 'https://example.com/instead',
    });
    expect(after.map((link) => link.id)).not.toContain(toPage!.id);
    expect(after.map((link) => link.id)).not.toContain(toAddress!.id);
  });

  it('takes out nothing but a link for a link deleted', async () => {
    pagesOf(await engine.open(linksPdf()));
    const doc = PdfLiveChanges.load();
    // A name no link of the file holds: the links stay as they are.
    PdfChangeset.apply(doc, [PdfChange.removeFromFile('o:1', 'link')]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    pagesOf(await engine.open(baked.bytes));
    expect(await engine.links(0)).toHaveLength(5);
  });

  // objects.md "Links": Look, Locked; "In the file": a visible link's border and colour, a locked link's flag.
  it('writes each look and the lock, read back as written; an invisible link reads none', async () => {
    const pages = pagesOf(await engine.open(stored));
    const doc = PdfLiveChanges.load();
    const looks = [
      { line: '#ff0000', lineWidth: 'thin', lineStyle: 'solid' },
      { line: '#0000ff', lineWidth: 'medium', lineStyle: 'dashed' },
      { line: '#008000', lineWidth: 'thick', lineStyle: 'underline' },
    ] as const;
    PdfChangeset.apply(doc, [
      ...looks.map((look, at) =>
        PdfChange.addLink(
          pages[0]!.name,
          AddedName.fresh(),
          AddedLink.of(
            [72, 700 - at * 50, 216, 718 - at * 50],
            { address: 'https://example.com/' },
            {
              look,
              locked: at === 0,
            },
          ),
        ),
      ),
      PdfChange.addLink(
        pages[0]!.name,
        AddedName.fresh(),
        AddedLink.of([72, 500, 216, 518], { page: pages[1]!.name }),
      ),
    ]);
    const baked = await engine.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    pagesOf(await engine.open(baked.bytes));
    const byTop = [...(await engine.links(0))].sort((a, b) => b.rect[3] - a.rect[3]);
    expect(byTop.map((link) => link.look)).toEqual([...looks, null]);
    expect(byTop.map((link) => link.locked)).toEqual([true, false, false, false]);
    // Written as Acrobat writes a link: no appearance, so LiveDoc draws its line.
    expect(byTop.map((link) => link.drawn)).toEqual([false, false, false, false]);
  });
});
