// agents.md "How a changeset is written": text is read from the file as a view reads it, its pages in the live changes'
// order; a mark lands on the stored file's page it names, in that page's own space.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import type { PdfEngine } from '../engine-contract';
import { createPdfEngine } from '../engine/index';
import { PageOrder } from '../page-order';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import {
  commentedPdf,
  FIXTURE_LINE,
  labelledPdf,
  outlinePdf,
  protectedPdf,
  readerWasm,
  signedPdf,
  textPdf,
} from '../testing/fixtures';
import { applyPdfChangeset } from './apply';
import { readPdfForChangeset } from './changeset-reading';
import { parsePdfOps } from './parse';

let engine: PdfEngine;
beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});
afterAll(() => engine.close());

async function read(stored: Uint8Array<ArrayBuffer>, live = PdfLiveChanges.load(), baked = false) {
  const answer = await readPdfForChangeset(engine, {
    stored,
    file: baked ? stored.slice() : stored,
    baked,
    liveChanges: live,
  });
  if (!answer.ok) throw new Error(answer.refusal);
  return answer.reading;
}

describe('readPdfForChangeset', () => {
  it('reads each page’s name, text, crop box and turn', async () => {
    const stored = await textPdf(2);
    const reading = await read(stored);
    expect(reading.storedPages).toBe(2);
    expect(reading.pages).toHaveLength(2);
    expect(reading.pages[0]!.text?.text).toContain(FIXTURE_LINE);
    expect(reading.pages[1]!.text?.text).toContain('Page 2');
    expect(reading.pages[0]).toMatchObject({ box: [0, 0, 612, 792], turn: 0 });
    expect(reading.pages[0]!.name).not.toBe(reading.pages[1]!.name);
  });

  it('names the pages in the live changes’ order where it reads the bake', async () => {
    const stored = await textPdf(2);
    const names = (await read(stored)).pages.map((page) => page.name);
    const live = PdfLiveChanges.load();
    const ranks = PageOrder.moveRanks(PageOrder.ranked(names, new Map()), [names[1]!], 0);
    const moved = PdfChangeset.apply(
      live,
      [...ranks].map(([page, rank]) => PdfChange.movePage(page, null, rank)!),
    );
    expect(moved.ok).toBe(true);
    const reading = await read(stored, live, true);
    expect(reading.pages.map((page) => page.name)).toEqual([names[1], names[0]]);
  });

  it('holds the file’s own marks, never their replies nor those deleted here', async () => {
    expect((await read(commentedPdf())).fileMarks).toEqual([
      { id: 'box', locked: false },
      { id: 'note', locked: false },
    ]);
    const live = PdfLiveChanges.load();
    expect(PdfChange.apply(live, PdfChange.removeFromFile('note', 'mark'))).toBeNull();
    expect((await read(commentedPdf(), live)).fileMarks).toEqual([{ id: 'box', locked: false }]);
  });

  it('reads the stored file’s own bookmarks, label ranges, turns and signatures', async () => {
    const outlined = await read(outlinePdf());
    expect(outlined.outline.length).toBeGreaterThan(0);
    expect(outlined.outline.every((item) => item.id)).toBe(true);
    expect(outlined.signed).toBe(false);
    const labelled = await read(labelledPdf());
    expect([...(labelled.fileLabels?.values() ?? [])].map((range) => range.style)).toEqual([
      'i',
      '1',
    ]);
    expect(labelled.storedFile.names).toEqual(labelled.pages.map((page) => page.name));
    expect([...labelled.storedFile.turns.values()]).toEqual([0, 0, 0]);
    expect((await read(await signedPdf())).signed).toBe(true);
  });

  it('refuses a protected file by name', async () => {
    const locked = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
    expect(
      await readPdfForChangeset(engine, {
        stored: locked,
        file: locked,
        baked: false,
        liveChanges: PdfLiveChanges.load(),
      }),
    ).toEqual({ ok: false, refusal: 'pdf_protected' });
  });

  it('lets a changeset mark text where the file holds it, on the stored page it names', async () => {
    const stored = await textPdf(2);
    const reading = await read(stored);
    const parsed = parsePdfOps('highlight "Page 2"');
    if (!parsed.ok) throw new Error(parsed.message);
    const applied = applyPdfChangeset({
      state: [],
      stored: { blob: 'b'.repeat(64) as BlobKey, pages: reading.storedPages },
      pages: reading.pages,
      fields: reading.fields,
      fileMarks: reading.fileMarks,
      storedFile: reading.storedFile,
      outline: reading.outline,
      fileLabels: reading.fileLabels,
      signed: reading.signed,
      ops: parsed.ops,
      author: { key: 'k', name: 'Ada', colour: '#336699' },
      edits: false,
      now: 1,
      newId: () => 'm1',
    });
    expect(applied.ok && applied.results).toEqual(['highlighted m1 page 2 "Page 2"']);
    const doc = PdfLiveChanges.load(applied.ok && applied.update ? [applied.update] : []);
    expect(PdfLiveChanges.marks(doc)[0]?.page).toBe(reading.pages[1]!.name);
  });
});
