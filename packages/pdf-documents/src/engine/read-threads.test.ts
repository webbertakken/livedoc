// docs/specs/035-pdf-documents/comments.md "In the file": a file's own threads read once it opens, no page drawn. A
// markup annotation with words, or answered by a reply, begins a thread; a Text box's, a Callout's and a stamp's words
// are their own; a reply answers with `RT /R` or none and is ordered by date; the latest Review state resolves it on
// Completed or Accepted; every comment "From the file"; what a bake wrote is said.
import { beforeAll, describe, expect, it } from 'vitest';
import { COMMENT_TEXT_MAX } from '@livedoc/live-updates';
import { FILE_AUTHOR_COLOUR } from '@livedoc/document';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { Mark } from '../mark';
import type { PageName } from '../page-name';
import { PdfThreads } from '../threads';
import { readerWasm, reviewedPdf, reviewedWithStatesPdf, textPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';

const logged: string[] = [];
const engineOver = async (bytes: Uint8Array<ArrayBuffer>) => {
  const engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
  const opened = await engine.open(bytes);
  if (!opened.ok) throw new Error('the file did not open');
  return { engine, pages: opened.pages.map((page) => page.name) };
};

const ms = (seconds: number) => Date.UTC(2026, 10, 21, 14, 0, seconds);

const fromFile = (name: string) => ({ name, colour: FILE_AUTHOR_COLOUR, fromFile: true });

describe("reading a file's own threads", () => {
  let engine: PdfEngine;
  let pages: readonly PageName[];
  beforeAll(async () => {
    logged.length = 0;
    ({ engine, pages } = await engineOver(await reviewedPdf()));
  });

  it('begins a thread on a mark with words or replies, its replies by date, its state the latest', async () => {
    const threads = await engine.fileThreads();
    const h1 = threads.find((thread) => thread.mark === 'h1')!;
    expect(h1.resolved).toBe(true);
    expect(h1.comments.map(({ comment }) => [comment.id, comment.at])).toEqual([
      ['h1', ms(1)],
      ['r-early', ms(5)],
      ['r-late', ms(9)],
    ]);
    expect(h1.comments[0]!.comment).toEqual({
      id: 'h1',
      text: 'Check this figure',
      at: ms(1),
      author: fromFile('Kim'),
    });
    expect(h1.comments[1]!.comment.text).toHaveLength(COMMENT_TEXT_MAX);
    expect(h1.comments.every(({ written }) => !written)).toBe(true);
  });

  it("never reads a box's own words, a grouped member or an empty shape as a comment", async () => {
    const threads = await engine.fileThreads();
    const marks = threads.map((thread) => thread.mark);
    expect(marks).not.toContain('box');
    expect(marks).not.toContain('member');
    expect(marks).not.toContain('empty');
    expect(
      threads.find((t) => t.mark === 'box2')!.comments.map(({ comment }) => comment.id),
    ).toEqual(['box2-reply']);
  });

  it('names a Note without a name by its object, and a thread by its page', async () => {
    const threads = await engine.fileThreads();
    const note = threads.find((thread) => thread.mark.startsWith('o:'))!;
    expect(note.comments[0]!.comment).toMatchObject({ text: 'A loose note', author: fromFile('') });
    expect(threads.find((thread) => thread.mark === 'sq2')!.page).toBe(pages[1]);
    expect(threads.find((thread) => thread.mark === 'h1')!.page).toBe(pages[0]);
  });

  it('counts what it read once a file', async () => {
    await engine.fileThreads();
    expect(logged.filter((line) => line.startsWith('[pdf] threads-read'))).toEqual([
      '[pdf] threads-read count=4 replies=2 from-file=6',
    ]);
  });

  // organising-pages.md "Together": a thread stays on its page, whatever order the pages stand in or how many show.
  it('names a thread by its page when the pages were moved or deleted first', async () => {
    const moved = await engineOver(await reviewedPdf());
    await moved.engine.arrangePages([moved.pages[1]!]);
    const threads = await moved.engine.fileThreads();
    expect(threads.find((thread) => thread.mark === 'sq2')!.page).toBe(moved.pages[1]);
    expect(threads.find((thread) => thread.mark === 'h1')!.page).toBe(moved.pages[0]);
  });
});

describe("reading a file's own states", () => {
  it('reads each Review state it names as the thread’s history, by date, its giver the file’s', async () => {
    const { engine } = await engineOver(await reviewedWithStatesPdf());
    const h1 = (await engine.fileThreads()).find((thread) => thread.mark === 'h1')!;
    expect(h1.resolved).toBe(true);
    expect(h1.states).toEqual([
      {
        state: {
          id: 'h1-rejected',
          state: 'Rejected',
          at: ms(7),
          by: { name: 'Lee', fromFile: true },
        },
        written: false,
      },
      {
        state: { id: 'h1-state', state: 'Accepted', at: ms(10), by: { name: '', fromFile: true } },
        written: false,
      },
    ]);
  });
});

describe('reading threads a bake wrote', () => {
  it("says which comments a bake wrote, the first in its mark's words among them", async () => {
    const {
      engine: first,
      pages: [page],
    } = await engineOver(await textPdf(1));
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.addMark(
      doc,
      Mark.highlight({
        id: 'hl',
        page: page!,
        colour: '#fdf1a9',
        opacity: 1,
        author: 'Ada',
        authorKey: 'k-ada',
        createdAt: 0,
        quads: [[72, 724, 180, 724, 72, 712, 180, 712]],
        text: 'The quick',
      })!,
    );
    const ada = { key: 'k-ada', name: 'Ada', colour: '#112233' };
    PdfThreads.begin(doc, 'hl', { id: 'c1', text: 'Why?', at: ms(1), author: ada }, null);
    PdfThreads.reply(doc, 'hl', { id: 'c2', text: 'Because', at: ms(2), author: ada }, null);
    const by = { name: 'Ada', key: 'k-ada' };
    PdfThreads.give(doc, 'hl', { id: 's1', state: 'Rejected', at: ms(3), by }, null);
    PdfThreads.give(doc, 'hl', { id: 's2', state: 'Completed', at: ms(4), by }, null);
    const baked = await first.bake(PdfLiveChanges.encode(doc));
    if (!baked.ok) throw new Error(baked.refusal);
    const threads = await (await engineOver(baked.bytes)).engine.fileThreads();
    expect(threads).toEqual([
      {
        mark: 'hl',
        page,
        resolved: true,
        comments: [
          { comment: { id: 'c1', text: 'Why?', at: 0, author: fromFile('Ada') }, written: true },
          {
            comment: { id: 'c2', text: 'Because', at: ms(2), author: fromFile('Ada') },
            written: true,
          },
        ],
        states: [
          {
            state: { id: 's1', state: 'Rejected', at: ms(3), by: { name: 'Ada', fromFile: true } },
            written: true,
          },
          {
            state: { id: 's2', state: 'Completed', at: ms(4), by: { name: 'Ada', fromFile: true } },
            written: true,
          },
        ],
      },
    ]);
  });
});
