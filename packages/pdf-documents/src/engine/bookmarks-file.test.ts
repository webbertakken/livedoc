// document-tools.md "Changing bookmarks": the stored file's bookmarks named by their objects as the reader walks them,
// and the outline written anew as an addition: renamed, retargeted, deleted, added under a parent, each bookmark of
// the file keeping its object and its action; one to a page no longer there written with no destination.
import { beforeAll, describe, expect, it } from 'vitest';
import { PdfArray, PdfDict, PdfRef } from '@libpdf/core';
import type { PdfEngine } from '../engine-contract';
import { Bookmarks } from '../bookmarks';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { bookmarkLooksOf, circularOutlinePdf, outlinePdf, readerWasm } from '../testing/fixtures';
import { heldBookmarks } from './bookmarks-file';
import { createPdfEngine } from './index';
import { openWriter } from './writer';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});

const startsWith = (bytes: Uint8Array, prefix: Uint8Array) =>
  bytes.length >= prefix.length && prefix.every((byte, at) => bytes[at] === byte);

describe('the stored file’s bookmarks', () => {
  it('are walked as the reader walks them, each named by its object', async () => {
    const pdf = (await openWriter(outlinePdf(), null))!;
    expect(heldBookmarks(pdf).map(({ id, title, depth }) => [id, title, depth])).toEqual([
      ['o:6', 'Chapter 1', 0],
      ['o:7', 'Section 1.1', 1],
      ['o:8', 'Website', 0],
      ['o:9', 'Run it', 0],
      ['o:10', 'Elsewhere', 0],
    ]);
  });

  it('carry their look: bold, italic and a colour, black or none read as Automatic', async () => {
    const opened = await engine.open(outlinePdf());
    if (!opened.ok) throw new Error('did not open');
    const { items } = await engine.outline();
    expect(items.map(({ look }) => look)).toEqual([
      { bold: false, italic: false, colour: null },
      { bold: true, italic: false, colour: '#cc0000' },
      { bold: false, italic: true, colour: null },
      { bold: false, italic: false, colour: null },
      { bold: false, italic: false, colour: null },
    ]);
  });

  it('are never walked twice round a loop', async () => {
    const pdf = (await openWriter(circularOutlinePdf(), null))!;
    expect(heldBookmarks(pdf).length).toBeLessThanOrEqual(3);
  });

  it('carry their ids in the engine’s outline, by place', async () => {
    const opened = await engine.open(outlinePdf());
    if (!opened.ok) throw new Error('did not open');
    const { items } = await engine.outline();
    expect(items.map(({ id }) => id)).toEqual(['o:6', 'o:7', 'o:8', 'o:9', 'o:10']);
  });
});

describe('bookmarks in the bake', () => {
  async function baked(changes: (pages: readonly string[]) => PdfChange[]) {
    const stored = outlinePdf();
    const opened = await engine.open(stored);
    if (!opened.ok) throw new Error('did not open');
    const doc = PdfLiveChanges.load();
    const names = opened.pages.map(({ name }) => name);
    expect(PdfChangeset.apply(doc, changes(names)).ok).toBe(true);
    const result = await engine.bake(PdfLiveChanges.encode(doc));
    if (!result.ok) throw new Error(result.refusal);
    return { stored, result };
  }

  it('writes the outline anew as an addition, the file’s own keeping their objects and actions', async () => {
    const { stored, result } = await baked((pages) => [
      PdfChange.bookmark('o:6', false, { title: 'Introduction' }),
      PdfChange.bookmark('o:7', false, { deleted: true }),
      PdfChange.bookmark('n:added', false, {
        title: 'Appendix',
        parent: 'o:6',
        rank: Bookmarks.lastRank([], new Map(), 'o:6'),
        to: { page: pages[1] as never, top: 500, zoom: 2 },
      }),
      PdfChange.bookmark('o:8', false, { title: 'Site' }),
    ]);
    expect(result.kind).toBe('addition');
    expect(startsWith(result.bytes, stored)).toBe(true);
    const opened = await engine.open(result.bytes);
    if (!opened.ok) throw new Error('did not reopen');
    const { items } = await engine.outline();
    expect(items.map(({ title, depth }) => [title, depth])).toEqual([
      ['Introduction', 0],
      ['Appendix', 1],
      ['Site', 0],
      ['Run it', 0],
      ['Elsewhere', 0],
    ]);
    expect(items[1]!.target).toMatchObject({ kind: 'place', page: opened.pages[1]!.name, y: 500 });
    expect(items[2]!.target).toEqual({ kind: 'address', address: 'https://example.com/a' });
    expect(items[3]!.target).toEqual({ kind: 'action', action: 'launch' });
    expect(items.map(({ id }) => id).slice(0, 1)).toEqual(['o:6']);
  });

  it('writes a look changed: its flags, other bits kept, and its colour, taken away for Automatic', async () => {
    const { result } = await baked(() => [
      PdfChange.bookmark('o:6', false, { bold: true, italic: true, colour: '#1e90ff' }),
      PdfChange.bookmark('o:7', false, { bold: false, colour: null }),
      PdfChange.bookmark('o:8', false, { italic: false }),
    ]);
    expect(result.kind).toBe('addition');
    const looks = await bookmarkLooksOf(result.bytes);
    expect(looks.slice(0, 3)).toEqual([
      ['Chapter 1', { bold: true, italic: true, colour: '#1e90ff' }, 3],
      ['Section 1.1', { bold: false, italic: false, colour: null }, 0],
      ['Website', { bold: false, italic: false, colour: null }, 4],
    ]);
  });

  it('writes a bookmark retargeted to a page no longer there with no destination', async () => {
    const { result } = await baked((pages) => [
      PdfChange.bookmark('o:6', false, { to: { page: pages[1] as never, top: null, zoom: null } }),
      PdfChange.deletePage(pages[1] as never, null, 'Ada')!,
    ]);
    const pdf = (await openWriter(result.bytes, null))!;
    const first = heldBookmarks(pdf)[0]!;
    const dict = pdf.getObject(first.ref as PdfRef) as PdfDict;
    expect(dict.get('Dest')).toBeUndefined();
    expect(dict.get('A')).toBeUndefined();
  });

  it('writes an address as a URI action in place of a destination, and a page again in place of it', async () => {
    const { result } = await baked((pages) => [
      PdfChange.bookmark('o:6', false, { to: { address: 'https://example.com/terms' } }),
      PdfChange.bookmark('o:8', false, { to: { page: pages[0] as never, top: null, zoom: null } }),
    ]);
    expect(result.kind).toBe('addition');
    const opened = await engine.open(result.bytes);
    if (!opened.ok) throw new Error('did not reopen');
    const { items } = await engine.outline();
    expect(items[0]!.target).toEqual({ kind: 'address', address: 'https://example.com/terms' });
    expect(items[2]!.target).toMatchObject({ kind: 'place', page: opened.pages[0]!.name });
    const pdf = (await openWriter(result.bytes, null))!;
    const [chapter, , website] = heldBookmarks(pdf).map(
      ({ ref }) => pdf.getObject(ref as PdfRef) as PdfDict,
    );
    expect(chapter!.get('Dest')).toBeUndefined();
    expect(website!.get('A')).toBeUndefined();
  });

  it('leaves the outline as the file has it where no bookmark changed', async () => {
    const { stored, result } = await baked(() => [
      PdfChange.bookmark('o:6', false, { title: 'Chapter 1' }),
    ]);
    const pdf = (await openWriter(result.bytes, null))!;
    expect(heldBookmarks(pdf).map(({ title }) => title)).toEqual([
      'Chapter 1',
      'Section 1.1',
      'Website',
      'Run it',
      'Elsewhere',
    ]);
    expect(startsWith(result.bytes, stored)).toBe(true);
    const root = pdf.getObject(pdf.getCatalog().get('Outlines') as PdfRef) as PdfDict;
    expect(root.get('First')).toBeInstanceOf(PdfRef);
    expect(PdfArray).toBeDefined();
  });
});
