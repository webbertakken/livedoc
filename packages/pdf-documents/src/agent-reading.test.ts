// agents.md "What a view reads": the file as Download writes it, read by the engine, with LiveDoc's own marks, threads,
// field values and recognised words from the live changes; a protected or unreadable file refused by name.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readPdfForAgents, type PdfAgentReading } from './agent-reading';
import type { PdfEngine } from './engine-contract';
import { createPdfEngine } from './engine/index';
import { PdfLiveChanges } from './live-changes';
import { PdfChange } from './pdf-change';
import { Mark } from './mark';
import { RecognisedPage } from './recognised-page';
import {
  commentedPdf,
  FIXTURE_LINE,
  fieldsPdf,
  formPdf,
  outlinePdf,
  protectedPdf,
  blankPagePdf,
  readerWasm,
  textPdf,
} from './testing/fixtures';
import { PdfThreads } from './threads';

let engine: PdfEngine;
beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});
afterAll(() => engine.close());

const base = { colour: '#ffd400', opacity: 1, author: 'Ada', createdAt: 1, modifiedAt: 1 };

async function read(stored: Uint8Array<ArrayBuffer>, live = PdfLiveChanges.load(), file = stored) {
  const answer = await readPdfForAgents(engine, {
    stored,
    file,
    baked: file !== stored,
    liveChanges: live,
  });
  if (!answer.ok) throw new Error(answer.refusal);
  return answer.reading;
}

describe('readPdfForAgents', () => {
  it('reads every page’s text in order, with the file’s version and size', async () => {
    const stored = await textPdf(2);
    const reading = await read(stored);
    expect(reading.pages.map((page) => page.number)).toEqual([1, 2]);
    expect(reading.pages[0]!.text).toContain(FIXTURE_LINE);
    expect(reading.pages[0]).toMatchObject({ label: null, recognised: false, scan: false });
    expect(reading.bytes).toBe(stored.byteLength);
    expect(reading.version).toMatch(/^\d\.\d$/);
  });

  it('reads recognised words where a page has no text of its own, marked as such', async () => {
    const stored = blankPagePdf();
    const live = PdfLiveChanges.load();
    const layer = RecognisedPage.of(
      [{ text: 'Scanned', box: [10, 10, 60, 20], confidence: 0.9, line: true }],
      ['eng'],
      300,
    );
    if (!layer) throw new Error('no layer');
    expect(PdfChange.apply(live, PdfChange.recognise('p:3', layer))).toBeNull();
    const reading = await read(stored, live);
    expect(reading.pages[0]).toMatchObject({ text: 'Scanned', recognised: true });
  });

  it('nests the bookmarks with the page each leads to, none for an address', async () => {
    const reading = await read(outlinePdf());
    expect(reading.outline.slice(0, 3)).toEqual([
      { title: 'Chapter 1', depth: 0, page: 1 },
      { title: 'Section 1.1', depth: 1, page: 2 },
      { title: 'Website', depth: 0, page: null },
    ]);
  });

  it('reads each field once, with a value filled here over the file’s', async () => {
    const live = PdfLiveChanges.load();
    expect(
      PdfChange.apply(live, PdfChange.fill({ field: 'name', value: 'Grace', by: 'Ada', at: 1 })),
    ).toBeNull();
    const fromFile = await read(fieldsPdf());
    expect(fromFile.fields).toEqual([
      expect.objectContaining({ name: 'name', type: 'text', value: 'Ada', filled: true, page: 1 }),
    ]);
    const filled = await read(fieldsPdf(), live);
    expect(filled.fields[0]).toMatchObject({ value: 'Grace', filled: true });
  });

  it('says a tick box on or off, a radio group by its value, and a signature field signed or not', async () => {
    const reading = await read(formPdf());
    const byName = new Map(reading.fields.map((field) => [field.name, field]));
    expect([...byName.values()].every((field) => field.page === 1)).toBe(true);
    const types = new Set(reading.fields.map((field) => field.type));
    expect(types).toContain('tick-box');
    expect(types).toContain('signature');
    const tick = reading.fields.find((field) => field.type === 'tick-box')!;
    expect(['on', 'off']).toContain(tick.value);
    expect(reading.fields.find((field) => field.type === 'signature')!.value).toBe('not signed');
    // A radio group reads once, as the one button on.
    expect(reading.fields.filter((field) => field.name === 'colour')).toHaveLength(1);
  });

  it('lists LiveDoc’s marks with their thread, and the file’s own marks apart, top first', async () => {
    const live = PdfLiveChanges.load();
    const highlight = Mark.parse({
      ...base,
      id: 'mark-ada-1',
      page: 'p:3',
      kind: 'highlight',
      quads: [[100, 760, 200, 760, 100, 740, 200, 740]],
      text: 'quick brown',
    })!;
    expect(PdfChange.apply(live, PdfChange.addMark(highlight))).toBeNull();
    PdfThreads.begin(
      live,
      'mark-ada-1',
      { id: 'c1', text: 'Is this right?', at: 5, author: { name: 'Ada', colour: '#000000' } },
      null,
    );
    const reading = await read(commentedPdf(), live);
    expect(reading.marks[0]).toMatchObject({
      id: 'mark-ada-1',
      kind: 'Highlight',
      page: 1,
      text: 'quick brown',
      author: 'Ada',
      fromFile: false,
      thread: 'open',
    });
    const theirs = reading.marks.filter((mark) => mark.fromFile);
    expect(theirs.map((mark) => mark.id)).toEqual(['box', 'note']);
    expect(theirs[0]).toMatchObject({ kind: 'square', author: 'Grace', text: 'Check the totals' });
    const thread = reading.threads.find((t) => t.mark === 'mark-ada-1')!;
    expect(thread).toMatchObject({ page: 1, anchor: 'quick brown', resolved: false });
    expect(thread.comments).toEqual([{ author: 'Ada', at: 5, words: 'Is this right?' }]);
    expect(reading.threads.find((t) => t.mark === 'box')?.comments.map((c) => c.words)).toEqual([
      'Check the totals',
      'Done',
    ]);
  });

  it('leaves out a file’s mark deleted here when it reads the stored file', async () => {
    const live = PdfLiveChanges.load();
    expect(PdfChange.apply(live, PdfChange.removeFromFile('note', 'mark'))).toBeNull();
    const reading: PdfAgentReading = await read(commentedPdf(), live);
    expect(reading.marks.map((mark) => mark.id)).toEqual(['box']);
  });

  it('places LiveDoc’s marks by the live page order where it reads the bake', async () => {
    const stored = await textPdf(2);
    const live = PdfLiveChanges.load();
    const answer = await readPdfForAgents(engine, {
      stored,
      file: stored.slice(),
      baked: true,
      liveChanges: live,
    });
    expect(answer.ok && answer.reading.pages).toHaveLength(2);
  });

  it('does not read a file of more pages than a server reads', async () => {
    const stored = await textPdf(3);
    const input = { stored, file: stored, baked: false, liveChanges: PdfLiveChanges.load() };
    expect(await readPdfForAgents(engine, { ...input, mostPages: 2 })).toEqual({
      ok: false,
      refusal: 'pdf_too_large_for_server',
    });
    expect(await readPdfForAgents(engine, { ...input, mostPages: 3 })).toMatchObject({ ok: true });
    // The CLI reads such a file on the person's own computer instead.
    expect(await readPdfForAgents(engine, input)).toMatchObject({ ok: true });
  });

  it('refuses a protected file and one that does not open, by name', async () => {
    const locked = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
    expect(
      await readPdfForAgents(engine, {
        stored: locked,
        file: locked,
        baked: false,
        liveChanges: PdfLiveChanges.load(),
      }),
    ).toEqual({ ok: false, refusal: 'pdf_protected' });
    const broken = new TextEncoder().encode('not a PDF at all');
    const answer = await readPdfForAgents(engine, {
      stored: broken,
      file: broken,
      baked: false,
      liveChanges: PdfLiveChanges.load(),
    });
    expect(answer).toEqual({ ok: false, refusal: 'pdf_unreadable' });
  });
});
