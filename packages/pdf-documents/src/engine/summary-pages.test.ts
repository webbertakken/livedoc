import { describe, expect, it } from 'vitest';
import type { CommentsSummary, SummaryThread } from '../comments-summary';
import { markFaceFiles, readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { SUMMARY_PAGE, wrapped, writeCommentsSummary } from './summary-pages';

const AT = new Date(Date.UTC(2026, 10, 29, 9));

const thread = (head: string, words: string, state = 'Open'): SummaryThread => ({
  head,
  state,
  comments: [{ byline: 'Kim · 12 Nov 2026, 14:02', words }],
});

const summaryOf = (threads: readonly SummaryThread[], more = 'Page 1'): CommentsSummary => ({
  title: 'Comments on Q3 report',
  count: `${threads.length} comment threads`,
  sections: [{ heading: more, threads }],
});

async function written(summary: CommentsSummary) {
  const result = await writeCommentsSummary(summary, markFaceFiles, AT);
  if (!result.ok) throw new Error(`refused: ${result.refusal}`);
  const engine = await createPdfEngine({ wasm: readerWasm() });
  const open = await engine.open(result.bytes);
  if (!open.ok) throw new Error('the summary did not open');
  const texts: string[] = [];
  for (let at = 0; at < open.pages.length; at += 1) texts.push((await engine.pageText(at))!.text);
  const outline = await engine.outline();
  await engine.close();
  return { result, pages: open.pages, texts, outline };
}

// A measure of one point a character, for the wrap's own rules.
const byCharacters = (text: string) => [...text].length;

// comments.md "Summary": lines wrap at spaces; a word longer than a line is broken.
describe('wrapped', () => {
  it('wraps at spaces', () => {
    expect(wrapped('one two three four', 9, byCharacters)).toEqual(['one two', 'three', 'four']);
  });

  it('breaks a word longer than a line', () => {
    expect(wrapped('ab abcdefghij c', 4, byCharacters)).toEqual(['ab', 'abcd', 'efgh', 'ij c']);
  });

  it('keeps an empty line as one', () => {
    expect(wrapped('', 10, byCharacters)).toEqual(['']);
  });
});

describe('writeCommentsSummary', () => {
  it('writes the threads by page on A4, each with its head, state, byline and words', async () => {
    const { result, pages, texts } = await written(
      summaryOf([thread("Highlight on 'quarterly results'", 'Check the totals.')]),
    );
    expect(result.missing).toBe(0);
    expect(pages).toHaveLength(1);
    expect(pages[0]!.width).toBeCloseTo(SUMMARY_PAGE.width, 2);
    expect(pages[0]!.height).toBeCloseTo(SUMMARY_PAGE.height, 2);
    for (const words of [
      'Comments on Q3 report',
      '1 comment threads',
      'Page 1',
      "Highlight on 'quarterly results' · Open",
      'Kim · 12 Nov 2026, 14:02',
      'Check the totals.',
    ])
      expect(texts[0]).toContain(words);
  });

  it('sets every script the mark faces cover, none missing', async () => {
    const { result, texts } = await written(
      summaryOf([thread('Note', 'Ελληνικά, 日本語のテキスト, שלום, Привет')]),
    );
    expect(result.missing).toBe(0);
    expect(texts[0]).toContain('Ελληνικά');
    expect(texts[0]).toContain('Привет');
  });

  it('sets a right-to-left comment from the right margin, and a comment without words by its byline alone', async () => {
    const { result, texts } = await written(
      summaryOf([
        thread('Note', 'שלום עולם'),
        { head: 'Square', state: 'Resolved', comments: [{ byline: 'Bo', words: '' }] },
      ]),
    );
    expect(result.missing).toBe(0);
    expect(texts[0]).toContain('שלום');
    expect(texts[0]).toContain('Square · Resolved');
  });

  it('is refused where the mark faces do not load', async () => {
    const gone = () => Promise.reject(new Error('offline'));
    expect(await writeCommentsSummary(summaryOf([thread('Note', 'x')]), gone, AT)).toEqual({
      ok: false,
      refusal: 'face',
    });
  });

  it('wraps a long comment onto more lines and more sheets, every word kept', async () => {
    const words = Array.from({ length: 1200 }, (_, at) => `word${at}`).join(' ');
    const { pages, texts } = await written(summaryOf([thread('Square', words)]));
    expect(pages.length).toBeGreaterThan(1);
    const all = texts.join(' ');
    expect(all).toContain('word0');
    expect(all).toContain('word1199');
  });

  it('marks each page heading as a bookmark, and keeps a heading with what follows it', async () => {
    const many = Array.from({ length: 36 }, (_, at) => thread(`Square ${at}`, 'Short.'));
    const summary: CommentsSummary = {
      title: 'Comments on Q3 report',
      count: '37 comment threads',
      sections: [
        { heading: 'Page 1', threads: many },
        { heading: 'Page 2', threads: [thread('Note', 'Last one.')] },
      ],
    };
    const { texts, outline } = await written(summary);
    expect(outline.items.map((item) => item.title)).toEqual(['Page 1', 'Page 2']);
    // Wherever Page 2's heading lands, its thread is on the same sheet.
    const sheet = texts.findIndex((text) => text.includes('Page 2'));
    expect(texts[sheet]).toContain('Note · Open');
  });
});
