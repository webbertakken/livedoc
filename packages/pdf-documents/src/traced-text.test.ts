// docs/specs/035-pdf-documents/accessibility.md "The accessible tree": the tree's own selection mirrors the canvas
// selection and the find highlight, marked where they lie in the tree's text, a joined space between two lines marked
// where the text either side of it is, the selection before a match, replacement text never marked.
import { describe, expect, it } from 'vitest';
import { PageTags, type TagNode } from './page-tags';
import { PageText, UNREADABLE_TEXT } from './page-text';
import { pageOf } from './testing/page-texts';
import { TextRange, type TextSpan } from './text-range';
import { TextMarks, TracedText, type MarkedRun, type TextMarking } from './traced-text';

const traced = (text: string, origins: readonly number[]): TracedText => ({
  text,
  origins: Int32Array.from(origins),
});

const marks = (more: Partial<TextMarks>): TextMarks => ({ ...TextMarks.NONE, ...more });

/** The runs of `text` marked as `spans` of the page's text say. */
const runsOf = (text: TracedText, length: number, more: Partial<TextMarks>): MarkedRun[] =>
  TracedText.runs(text, TextMarks.layer(marks(more), length));

const run = (text: string, marking: TextMarking | null = null): MarkedRun => ({ text, marking });

/** The page's units each unit of `text` came from, as the page's own text. */
const sourceOf = (page: PageText, text: TracedText): string =>
  [...text.origins].map((origin) => (origin < 0 ? '·' : page.text[origin])).join('');

describe('a traced text', () => {
  it('is written with no page units behind it', () => {
    expect(TracedText.written('ab')).toEqual(traced('ab', [-1, -1]));
    expect(TracedText.JOINED).toBe(-1);
  });

  it('joins parts end to end, their origins kept', () => {
    expect(
      TracedText.concat([traced('ab', [0, 1]), TracedText.written(' '), traced('c', [5])]),
    ).toEqual(traced('ab c', [0, 1, -1, 5]));
    expect(TracedText.concat([])).toEqual(traced('', []));
  });

  it('trims the spaces at either end', () => {
    expect(TracedText.trim(traced('  ab ', [0, 1, 2, 3, 4]))).toEqual(traced('ab', [2, 3]));
    expect(TracedText.trim(traced('   ', [0, 1, 2]))).toEqual(traced('', []));
  });

  it('collapses a run of spaces to one, traced to the first unit of it the page holds', () => {
    expect(TracedText.collapseSpaces(traced('a \n b', [0, -1, 5, 6, 7]))).toEqual(
      traced('a b', [0, 5, 7]),
    );
    expect(TracedText.collapseSpaces(traced('a  b', [0, -1, -1, 3]))).toEqual(
      traced('a b', [0, -1, 3]),
    );
  });

  it('splits at each separator, empty parts kept', () => {
    expect(TracedText.split(traced('a\n\nbc', [0, -1, -1, 3, 4]), '\n')).toEqual([
      traced('a', [0]),
      traced('', []),
      traced('bc', [3, 4]),
    ]);
  });

  it('is traced one step further, a unit with no origin behind it staying so', () => {
    expect(TracedText.through(traced('abc', [0, -1, 2]), Int32Array.from([7, 8]))).toEqual(
      traced('abc', [7, -1, -1]),
    );
  });
});

describe('the runs a tree marks', () => {
  const text = traced('one two', [0, 1, 2, 3, 4, 5, 6]);

  it('is one plain run where nothing is marked', () => {
    expect(runsOf(text, 7, {})).toEqual([run('one two')]);
    expect(TextMarks.empty(TextMarks.NONE)).toBe(true);
    expect(TextMarks.empty(marks({ found: [[0, 1]] }))).toBe(false);
  });

  it('marks a match, the current one and the selection apart', () => {
    expect(runsOf(text, 7, { found: [[0, 3]], current: [[4, 7]] })).toEqual([
      run('one', 'found'),
      run(' '),
      run('two', 'current'),
    ]);
  });

  it('marks the selection before a match where they overlap', () => {
    expect(runsOf(text, 7, { found: [[0, 7]], selected: [[2, 5]] })).toEqual([
      run('on', 'found'),
      run('e t', 'selected'),
      run('wo', 'found'),
    ]);
  });

  it('marks a joined space where the text either side of it is marked alike, and only there', () => {
    const joined = traced('ab cd', [0, 1, -1, 4, 5]);
    expect(runsOf(joined, 6, { selected: [[0, 6]] })).toEqual([run('ab cd', 'selected')]);
    expect(runsOf(joined, 6, { selected: [[0, 2]] })).toEqual([run('ab', 'selected'), run(' cd')]);
    expect(runsOf(traced(' a ', [-1, 0, -1]), 1, { selected: [[0, 1]] })).toEqual([
      run(' '),
      run('a', 'selected'),
      run(' '),
    ]);
  });

  it('holds spans past the page’s text to its length', () => {
    expect(runsOf(traced('ab', [0, 1]), 2, { selected: [[-3, 9]] })).toEqual([
      run('ab', 'selected'),
    ]);
    expect(runsOf(traced('ab', [0, 5]), 2, { selected: [[0, 9]] })).toEqual([
      run('a', 'selected'),
      run('b'),
    ]);
  });
});

describe('the tree’s text, traced to the page', () => {
  it('traces each paragraph to the page’s units, the joint between lines its own', () => {
    const page = pageOf([
      { text: 'The first line runs', x: 100, y: 700 },
      { text: 'all the way.', x: 100, y: 689 },
      { text: 'Next one.', x: 100, y: 600 },
    ]);
    const [first, next] = TextRange.paragraphsTraced(page);
    expect(first!.text).toBe('The first line runs all the way.');
    expect(sourceOf(page, first!)).toBe('The first line runs·all the way.');
    expect(sourceOf(page, next!)).toBe('Next one.');

    // A selection from "runs" over the line's end to "all" marks the joint between them too.
    const runs = (span: TextSpan) =>
      TracedText.runs(first!, TextMarks.layer(marks({ selected: [span] }), page.text.length));
    expect(runs([15, 24])).toEqual([
      run('The first line '),
      run('runs all', 'selected'),
      run(' the way.'),
    ]);
  });

  it('traces the rest joined into the last paragraph past the most a page holds', () => {
    const page = pageOf([
      { text: 'One', x: 100, y: 740 },
      { text: 'Two', x: 100, y: 700 },
      { text: 'Three', x: 100, y: 660 },
    ]);
    const paragraphs = TextRange.paragraphsTraced(page, 2);
    expect(paragraphs.map((paragraph) => paragraph.text)).toEqual(['One', 'Two Three']);
    expect(sourceOf(page, paragraphs[1]!)).toBe('Two·Three');
  });

  it('traces copied spans, each apart from the next by a written break', () => {
    const page = pageOf([{ text: 'Hello world', x: 100, y: 700 }]);
    const copied = TextRange.copiedTraced(page, [
      [0, 5],
      [6, 11],
    ]);
    expect(copied).toEqual(traced('Hello\nworld', [0, 1, 2, 3, 4, -1, 6, 7, 8, 9, 10]));
  });

  it('skips the mark of a word broken at a line’s end, tracing the letters either side', () => {
    const page = PageText.of(
      [...'ab\u0002cd'].map((unit) => unit.codePointAt(0)!),
      [0, 700, 8, 712, 10, 700, 18, 712, 20, 700, 28, 712, 30, 700, 38, 712, 40, 700, 48, 712],
    );
    expect(TextRange.copiedTraced(page, [TextRange.all(page)])).toEqual(
      traced('abcd', [0, 1, 3, 4]),
    );
  });

  it('traces unreadable text to the run it stands for, the rest to its own units', () => {
    const codes = [...'Due XyZ Friday'].map((unit) => unit.codePointAt(0)!);
    const boxes = Array.from({ length: codes.length * 4 }, (_, at) => Math.floor(at / 4) + 1);
    const page = PageText.of(codes, boxes, { unmapped: [4, 5, 6] });
    const { page: read, origins } = PageText.readAloudTraced(page);
    expect(read.text).toBe(`Due ${UNREADABLE_TEXT} Friday`);
    expect(origins[0]).toBe(0);
    expect(origins[4]).toBe(4);
    expect(origins.at(-1)).toBe(page.text.length - 1);
    expect(PageText.readAloud(page)).toEqual(read);

    const plain = PageText.of(codes, boxes);
    expect(PageText.readAloudTraced(plain)).toEqual({
      page: plain,
      origins: Int32Array.from(codes.map((_, at) => at)),
    });
  });

  it('traces the text of a page’s tags, replacement text to nothing', () => {
    const codes = [...'Title Body'].map((unit) => unit.codePointAt(0)!);
    const boxes = [...'Title Body'].flatMap((unit, at) =>
      unit === ' ' ? [0, 0, 0, 0] : [at * 10, 700, at * 10 + 8, 712],
    );
    const page = PageText.of(codes, boxes, {
      marked: [0, 0, 0, 0, 0, PageText.UNMARKED, 1, 1, 1, 1],
    });
    const el = (type: string, kids: readonly number[], actual = '') => ({
      type,
      alt: '',
      actual,
      lang: '',
      kids,
    });
    const reading = PageTags.readTraced(
      { elements: [el('H1', [0]), el('P', [1], 'Corps')], cut: false },
      page,
    );
    if (reading.source !== 'tags') throw new Error('read from geometry');
    const [heading, body] = reading.nodes as TagNode<TracedText>[];
    expect(heading!.kids).toEqual([traced('Title', [0, 1, 2, 3, 4])]);
    expect(body!.kids).toEqual([traced('Corps', [-1, -1, -1, -1, -1])]);
    expect(PageTags.readTraced(null, page)).toEqual({ source: 'geometry', why: 'absent' });
  });
});
