// docs/specs/035-pdf-documents/editing-text.md "Find and replace": the boxes' words as they stand searched page by page,
// only the matches Replace can reach found and tinted where their box lays them out; a Replace all read from every
// page, skipping and counting scans, boxes of Type 3 text not yet changed, boxes that can't be edited as text and
// boxes it would take past their limit; the faces its replacements need counted once.
import { describe, expect, it, vi } from 'vitest';
import {
  PageText,
  PDF_TEXT_BOX_MAX_CHARS,
  type BoxText,
  type FontSubstitute,
  type TextBox,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import type { PdfFindProgress, PdfFindResult } from './pdf-find';
import {
  boxEditOf,
  facesNeeded,
  findOnPage,
  planReplaceAll,
  searchPdfBoxes,
  stillStanding,
  type PdfReplaceSource,
} from './pdf-replace';

const boxOf = (first: number, words: string, readable = true): TextBox => ({
  fragments: [first],
  lines: [[first]],
  corners: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 10 },
    { x: 0, y: 10 },
  ],
  angle: 0,
  text: words,
  runs: [{ text: words, look: first }],
  readable,
});

const ADDED: TextBox = {
  ...boxOf(0, 'Added cat'),
  fragments: [],
  lines: [],
  added: { name: 'n:a1', look: { at: { x: 0, y: 0 }, width: 100, size: 12, font: 'Arimo' } },
};

/** One line, each character 6 points wide, on a baseline at 700; what the edit's words say of glyphs. */
function laidFor(edit: TextBoxEdit, extra: Partial<TextBoxLaidOut> = {}): TextBoxLaidOut {
  const length = edit.text.reduce((sum, run) => sum + run.text.length, 0);
  return {
    layout: {
      angle: 0,
      lines: [
        {
          start: 0,
          end: length,
          baseline: 700,
          size: 10,
          x: Array.from({ length: length + 1 }, (_, at) => at * 6),
        },
      ],
    },
    missing: 0,
    ...extra,
  } as TextBoxLaidOut;
}

const ARIMO: FontSubstitute = { font: 'Helvetica', family: 'Arimo' };

function sourceOf(
  pages: readonly (readonly TextBox[])[],
  {
    texts = new Map<string, BoxText>(),
    added = new Map<number, readonly TextBox[]>(),
    pageWords = [] as string[],
    lay = (edit: TextBoxEdit): TextBoxLaidOut | null => laidFor(edit),
  } = {},
): PdfReplaceSource {
  return {
    pages: pages.length,
    pageTextBoxes: vi.fn(async (index: number) =>
      pages[index] ? { source: 'geometry' as const, boxes: pages[index], cut: false } : null,
    ),
    pageText: vi.fn(async (index: number) => {
      const text = pageWords[index];
      return text === undefined
        ? null
        : PageText.of(
            [...text].map((c) => c.codePointAt(0)!),
            [...text].flatMap((_, at) => [at, 0, at + 1, 1]),
          );
    }),
    layTextBox: vi.fn(async (edit: TextBoxEdit) => lay(edit)),
    words: { texts, formats: new Map(), added },
  };
}

describe('finding in the boxes', () => {
  it('reads each box’s words as they stand, the added boxes after the page’s own', async () => {
    const source = sourceOf([[boxOf(1, 'A cat'), boxOf(2, 'No match')]], {
      texts: new Map([['0:2', [{ text: 'cat, cat', look: 2 }]]]),
      added: new Map([[0, [ADDED]]]),
    });
    const found = await findOnPage(source, 0, 'cat', {});
    expect(found.boxes.map(({ box, spans, changed }) => [box.text, spans, changed])).toEqual([
      ['A cat', [[2, 5]], false],
      [
        'No match',
        [
          [0, 3],
          [5, 8],
        ],
        true,
      ],
      ['Added cat', [[6, 9]], false],
    ]);
    expect(found.scan).toBe(false);
  });

  it('counts a page with words but no boxes as a scan where its words hold a match', async () => {
    const source = sourceOf([[], [], []], { pageWords: ['a scanned cat', 'nothing'] });
    expect((await findOnPage(source, 0, 'cat', {})).scan).toBe(true);
    expect((await findOnPage(source, 1, 'cat', {})).scan).toBe(false);
    expect((await findOnPage(source, 2, 'cat', {})).scan).toBe(false);
    // A page the engine has no boxes for reads as one without.
    expect((await findOnPage(source, 7, 'cat', {})).boxes).toEqual([]);
  });

  it('counts a box that can’t be edited as text, never finding in it', async () => {
    const found = await findOnPage(sourceOf([[boxOf(1, 'cat', false)]]), 0, 'cat', {});
    expect(found).toEqual({ boxes: [], scan: false, unreadable: 1 });
  });

  it('lays an edit out with the box’s format and an added box’s look', () => {
    const format = { width: 50 } as never;
    expect(boxEditOf({ page: 2, box: ADDED, format }, [{ text: 'x', look: -1 }])).toEqual({
      page: 2,
      lines: [],
      text: [{ text: 'x', look: -1 }],
      format,
      added: ADDED.added!.look,
    });
  });
});

describe('searching the boxes', () => {
  const search = async (source: PdfReplaceSource, most?: number, stopAfter = Infinity) => {
    const told: PdfFindProgress[] = [];
    await searchPdfBoxes(
      source,
      'cat',
      {},
      {
        onProgress: (now) => told.push(now),
        stopped: () => told.length >= stopAfter,
        ...(most === undefined ? {} : { most }),
      },
    );
    return told;
  };

  it('tells each page, each match tinted where its box lays it out', async () => {
    const told = await search(sourceOf([[boxOf(1, 'A cat')], [], [boxOf(3, 'cat')]]));
    expect(told.map(({ searched, total }) => [searched, total])).toEqual([
      [1, 1],
      [2, 1],
      [3, 2],
    ]);
    const first = told.at(-1)!.results[0] as Extract<PdfFindResult, { kind: 'box' }>;
    expect(first).toMatchObject({ kind: 'box', page: 0, span: [2, 5], snippet: { match: 'cat' } });
    expect(first.quads).toEqual([[12, 708, 30, 708, 12, 698, 30, 698]]);
  });

  it('tints the whole box where it can’t be laid out, and lists at most the most', async () => {
    const told = await search(sourceOf([[boxOf(1, 'cat cat')]], { lay: () => null }), 1);
    expect(told.at(-1)!.total).toBe(2);
    expect(told.at(-1)!.results).toHaveLength(1);
    expect((told.at(-1)!.results[0] as Extract<PdfFindResult, { kind: 'box' }>).quads).toEqual([
      [0, 10, 100, 10, 0, 0, 100, 0],
    ]);
  });

  it('passes over a box of Type 3 text not yet changed, and stops once a newer search began', async () => {
    const pictures = sourceOf([[boxOf(1, 'cat')], [boxOf(2, 'cat')]], {
      lay: (edit) => laidFor(edit, { drawings: true }),
      texts: new Map([['1:2', [{ text: 'cat', look: 2 }]]]),
    });
    expect(
      (await search(pictures))
        .at(-1)!
        .results.map((result) => (result as Extract<PdfFindResult, { kind: 'box' }>).page),
    ).toEqual([1]);
    expect(
      await search(sourceOf([[boxOf(1, 'cat')], [boxOf(2, 'cat')]]), undefined, 1),
    ).toHaveLength(1);
    expect(await search(sourceOf([[boxOf(1, 'cat')]]), undefined, 0)).toEqual([]);
    // A newer search begun while a page is read: that page is not told.
    const reading = sourceOf([[boxOf(1, 'cat')]]);
    const told: PdfFindProgress[] = [];
    await searchPdfBoxes(
      reading,
      'cat',
      {},
      {
        onProgress: (now) => told.push(now),
        stopped: () => vi.mocked(reading.pageTextBoxes).mock.calls.length > 0,
      },
    );
    expect(told).toEqual([]);
    // Listed in full under the most Find lists.
    expect((await search(sourceOf([[boxOf(1, 'cat cat')]]))).at(-1)!.results).toHaveLength(2);
  });
});

describe('the faces replacements need', () => {
  it('counts the replacements of a box that needs a face it did not before', () => {
    const before = laidFor({ page: 0, lines: [], text: [] });
    const after = laidFor({ page: 0, lines: [], text: [] }, { substitutes: [ARIMO] });
    expect(facesNeeded(before, after, 3)).toEqual({
      replacements: 3,
      families: ['Arimo'],
      none: false,
    });
    expect(facesNeeded(after, after, 3)).toEqual({ replacements: 0, families: [], none: false });
    const wanting = laidFor({ page: 0, lines: [], text: [] }, { missing: 2 });
    expect(facesNeeded(null, wanting, 1)).toEqual({ replacements: 1, families: [], none: true });
    expect(facesNeeded(null, null, 1)).toEqual({ replacements: 0, families: [], none: false });
    const faceless = laidFor(
      { page: 0, lines: [], text: [] },
      { substitutes: [{ font: 'Song', family: null }] },
    );
    expect(facesNeeded(before, faceless, 2)).toEqual({ replacements: 2, families: [], none: true });
    expect(facesNeeded(faceless, faceless, 2)).toEqual({
      replacements: 0,
      families: [],
      none: false,
    });
  });
});

describe('a Replace all', () => {
  it('replaces every match of every page, skipping and counting what it cannot reach', async () => {
    const big = 'cat'.padEnd(PDF_TEXT_BOX_MAX_CHARS, '.');
    const source = sourceOf(
      [
        [boxOf(1, 'cat and cat'), boxOf(2, 'cat', false)],
        [],
        [boxOf(3, 'cat'), boxOf(4, big), boxOf(5, 'Cat')],
      ],
      {
        pageWords: ['', 'scanned cat'],
        lay: (edit) =>
          edit.lines[0]?.[0] === 3
            ? laidFor(edit, { drawings: true })
            : laidFor(edit, edit.text[0]!.text.startsWith('dog') ? { substitutes: [ARIMO] } : {}),
      },
    );
    const plan = await planReplaceAll(source, 'cat', 'dogs', {});
    expect(plan.words[1]!.was).toEqual([{ text: 'Cat', look: 5 }]);
    expect(stillStanding(source.words, plan.words)).toBe(true);
    const typed = { texts: new Map([['2:5', [{ text: 'Caterpillar', look: 5 }]]]) };
    expect(stillStanding(typed, plan.words)).toBe(false);
    expect(plan.words.map(({ page, text }) => [page, text])).toEqual([
      [0, [{ text: 'dogs and dogs', look: 1 }]],
      [2, [{ text: 'dogs', look: 5 }]],
    ]);
    expect(plan.count).toBe(3);
    expect(plan.skipped).toEqual({ scans: 1, pictures: 1, unreadable: 1, full: 1 });
    expect(plan.faces).toEqual({ replacements: 3, families: ['Arimo'], none: false });
  });

  it('finds nothing to replace in a file without a match', async () => {
    const plan = await planReplaceAll(sourceOf([[boxOf(1, 'dog')]]), 'cat', 'x', {});
    expect(plan).toEqual({
      words: [],
      count: 0,
      skipped: { scans: 0, pictures: 0, unreadable: 0, full: 0 },
      faces: { replacements: 0, families: [], none: false },
      tooMany: false,
    });
  });

  // editing-text.md "Limits": more matches than `PDF_REPLACE_ALL_MAX` asks to narrow the search, replacing nothing.
  it('plans nothing where there are more matches than one Replace all makes', async () => {
    const source = sourceOf([[boxOf(1, 'cat cat')], [boxOf(2, 'cat')]]);
    const plan = await planReplaceAll(source, 'cat', 'x', {}, 2);
    expect(plan.tooMany).toBe(true);
    expect(plan.words).toEqual([]);
    expect(plan.count).toBe(3);
    expect((await planReplaceAll(source, 'cat', 'x', {}, 3)).tooMany).toBe(false);
  });
});
