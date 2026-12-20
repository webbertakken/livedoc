// docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to redact": every page searched in turn, told
// as it goes, at most the most listed and more said; a result a redaction mark covers is marked already.
import { describe, expect, it, vi } from 'vitest';
import {
  Mark,
  PageName,
  RedactionLook,
  type PageText,
  type Quad,
  type RedactionMark,
} from '@livedoc/pdf-documents';
import { coveredBy, searchToRedact, type RedactionFindProgress } from './pdf-redaction-find';

/** A page's text on one line, each character 10 points wide from x 0, from y 700 to 712. */
function pageText(text: string): PageText {
  const boxes = new Float32Array(text.length * 4);
  [...text].forEach((_, at) => boxes.set([at * 10, 700, at * 10 + 10, 712], at * 4));
  return { text, boxes, unmapped: [], cut: false, marked: null };
}

const TEXTS = [
  pageText('Mail ada@example.com today'),
  pageText('nothing'),
  pageText('a@b.io, c@d.io'),
];
const read = async (index: number) => TEXTS[index] ?? null;
const EMAIL = { by: 'patterns', patterns: ['email'] } as const;

const redaction = (quads: Quad[]): RedactionMark =>
  Mark.redaction({
    id: 'r',
    page: PageName.ofObject(3),
    quads,
    text: '',
    colour: '#c0392b',
    opacity: 1,
    ...RedactionLook.first(),
    author: 'Ada',
    createdAt: 1,
  }) as RedactionMark;

async function run(most?: number, marksOn = () => [] as RedactionMark[]) {
  const told: RedactionFindProgress[] = [];
  await searchToRedact(read, TEXTS.length, EMAIL, {
    marksOn,
    onProgress: (now) => told.push(now),
    stopped: () => false,
    ...(most === undefined ? {} : { most }),
  });
  return told;
}

describe('searchToRedact', () => {
  it('searches every page in turn, telling each, a result its glyphs, text and line', async () => {
    const told = await run();
    expect(told.map((now) => [now.searched, now.results.length, now.more])).toEqual([
      [1, 1, false],
      [2, 1, false],
      [3, 3, false],
    ]);
    const [first] = told.at(-1)!.results;
    expect(first).toMatchObject({
      id: '0:5',
      page: 0,
      span: [5, 20],
      text: 'ada@example.com',
      snippet: { before: 'Mail ', match: 'ada@example.com', after: ' today' },
      marked: false,
    });
    expect(first!.quads).toHaveLength(1);
  });

  it('stops past the most, saying there are more', async () => {
    const told = await run(2);
    expect(told.at(-1)).toMatchObject({ searched: 3, more: true });
    expect(told.at(-1)!.results).toHaveLength(2);
  });

  it('knows a result a redaction mark covers already', async () => {
    // Over x 40 to 210: all of "ada@example.com" (50 to 200) and "c@d.io" (80 to 140), not "a@b.io" (0 to 60).
    const over = redaction([Mark.quadOf([40, 690, 210, 720])]);
    const told = await run(undefined, () => [over]);
    expect(told.at(-1)!.results.map((result) => result.marked)).toEqual([true, false, true]);
  });

  it('tells nothing found at once for a search that asks for nothing', async () => {
    const onProgress = vi.fn();
    await searchToRedact(
      read,
      3,
      { by: 'words', words: ' ', options: {} },
      {
        marksOn: () => [],
        onProgress,
        stopped: () => false,
      },
    );
    expect(onProgress).toHaveBeenCalledExactlyOnceWith({ results: [], searched: 3, more: false });
  });

  it('stops once a newer search began', async () => {
    const onProgress = vi.fn();
    await searchToRedact(read, 3, EMAIL, { marksOn: () => [], onProgress, stopped: () => true });
    expect(onProgress).not.toHaveBeenCalled();
  });
});

describe('coveredBy', () => {
  const glyphs = Mark.quadOf([50, 700, 60, 712]);
  it('is covered where every glyph’s centre lies under a mark’s quad', () => {
    expect(coveredBy([glyphs], [redaction([Mark.quadOf([0, 690, 100, 720])])])).toBe(true);
    expect(coveredBy([glyphs], [redaction([Mark.quadOf([0, 690, 54, 720])])])).toBe(false);
    expect(coveredBy([], [redaction([Mark.quadOf([0, 0, 1000, 1000])])])).toBe(false);
  });
});
