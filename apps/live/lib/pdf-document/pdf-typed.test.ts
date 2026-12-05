// docs/specs/035-pdf-documents/marks.md "Making a mark": a press opens a box PDF_TEXT_BOX_WIDTH_PT wide that narrows
// to its longest line; a drag opens a box as wide as the drag and at least as high; a Callout's box hangs from its top
// right where what is meant lies to the right; a box is moved onto its page; nothing but spaces makes no mark; the
// first look; "Limits": PDF_MAX_MARKS; live-editing-and-storage.md "The layout".
import { describe, expect, it } from 'vitest';
import { standardColours, type BlobKey } from '@livedoc/document';
import {
  MarkTurn,
  PageName,
  PageReading,
  PDF_CALLOUT_KNEE_PT,
  PDF_MAX_MARKS,
  PDF_TEXT_BOX_WIDTH_PT,
  PDF_TEXT_PADDING_PT,
  PdfLiveChanges,
  TYPED_LINE_HEIGHT,
  TypedLayout,
  type Box,
} from '@livedoc/pdf-documents';
import {
  addTyped,
  boxCentre,
  changeTyped,
  combSpacing,
  openByDrag,
  openByKey,
  openByPress,
  pageBoxOf,
  PDF_CALLOUT_KEY_REACH_PT,
  TYPED_LOOK,
  TYPED_SIZE_PT,
  typedBox,
  typedOf,
  typedOnPage,
  type Typed,
} from './pdf-typed';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const stored = { blob: 'ab'.repeat(32) as BlobKey, pages: 2 };
const page = PageName.ofObject(4);
const T = 1_795_000_000_000;
const by = (id: string) => ({ author: 'Ada', now: T, id, look: TYPED_LOOK });
const LETTER: Box = [0, 0, 612, 792];
// One line at 10 points: the room inside the box and a line's height.
const ONE_LINE = 2 * PDF_TEXT_PADDING_PT + TYPED_LINE_HEIGHT * 10;
const THREE_LINES = 2 * PDF_TEXT_PADDING_PT + 3 * TYPED_LINE_HEIGHT * 10;
// "Hello" at 10 points is 22.78 wide; the box narrows to the next whole point.
const HELLO_BOX = Math.ceil(22.78 + 2 * PDF_TEXT_PADDING_PT);

describe('the first look of a Text or a Callout', () => {
  it('is the strong Red for light paper, opaque, at 12 points', () => {
    const red = standardColours('strong', 'light').find((colour) => colour.name === 'red')!.hex;
    expect(TYPED_LOOK).toEqual({ colour: red, opacity: 1 });
    expect(TYPED_SIZE_PT).toBe(12);
  });
});

describe('pageBoxOf', () => {
  it('spans the page as the file has it, however the view turns it', () => {
    expect(pageBoxOf([1, 0, 0, -1, 0, 792], { width: 612, height: 792 })).toEqual(LETTER);
    // A quarter turn: the view is the page on its side.
    expect(pageBoxOf([0, 1, 1, 0, 0, 0], { width: 792, height: 612 })).toEqual(LETTER);
  });

  it('spans nothing for a view that cannot be turned back to the page, where no press lands either', () => {
    expect(pageBoxOf([0, 0, 0, 0, 0, 0], { width: 10, height: 10 })).toEqual([
      Infinity,
      Infinity,
      -Infinity,
      -Infinity,
    ]);
  });
});

describe('a box opened by a press', () => {
  it('hangs from the press, PDF_TEXT_BOX_WIDTH_PT wide while typed in, then narrows to its words', () => {
    const opening = openByPress('text', { x: 100, y: 700 }, LETTER);
    expect(typedBox(opening, 'Hello', 10, LETTER, false)).toEqual([
      100,
      700 - ONE_LINE,
      100 + PDF_TEXT_BOX_WIDTH_PT,
      700,
    ]);
    expect(typedBox(opening, 'Hello', 10, LETTER, true)).toEqual([
      100,
      700 - ONE_LINE,
      100 + HELLO_BOX,
      700,
    ]);
  });

  it('is no wider than the page, and moved onto it at its side and its foot', () => {
    const narrow: Box = [0, 0, 150, 200];
    const opening = openByPress('text', { x: 120, y: 5 }, narrow);
    expect(opening.width).toBe(150);
    expect(typedBox(opening, 'Hi', 10, narrow, false)).toEqual([0, 0, 150, ONE_LINE]);
  });

  it('never narrows past one character and the room inside it', () => {
    const opening = openByPress('text', { x: 100, y: 700 }, LETTER);
    expect(typedBox(opening, 'i', 10, LETTER, true)[2]).toBe(100 + 10 + 2 * PDF_TEXT_PADDING_PT);
  });

  it('keeps a page’s top: a box taller than the page starts at it', () => {
    const short: Box = [0, 0, 400, 20];
    const opening = openByPress('text', { x: 0, y: 30 }, short);
    expect(typedBox(opening, 'a\nb', 10, short, false)[3]).toBe(20);
  });
});

// accessibility.md "Keyboard alone": Placing by keyboard, at the centre of the page in view; a Callout points at it,
// its box PDF_CALLOUT_KEY_REACH_PT above and right of it, held to the page.
describe('a box opened by Enter', () => {
  it('lands at the centre of the page', () => {
    expect(boxCentre(LETTER)).toEqual({ x: 306, y: 396 });
    expect(boxCentre([10, 20, 110, 220])).toEqual({ x: 60, y: 120 });
  });

  it('opens a Text as a press there would', () => {
    const at = { x: 306, y: 396 };
    expect(openByKey('text', at, LETTER)).toEqual(openByPress('text', at, LETTER));
  });

  it('opens a Callout pointing at the place, its corner up and right of it', () => {
    const at = { x: 306, y: 396 };
    const opening = openByKey('callout', at, LETTER);
    expect(opening.kind).toBe('callout');
    expect(opening.tip).toEqual(at);
    expect(opening.at).toEqual({
      x: 306 + PDF_CALLOUT_KEY_REACH_PT,
      y: 396 + PDF_CALLOUT_KEY_REACH_PT,
    });
    expect(opening.fromRight).toBe(false);
  });

  it('holds a Callout’s corner to the page', () => {
    const small: Box = [0, 0, 40, 40];
    expect(openByKey('callout', { x: 20, y: 20 }, small).at).toEqual({ x: 40, y: 40 });
  });
});

describe('a box opened by a drag', () => {
  it('is as wide as the drag and at least as high, from its top left', () => {
    const opening = openByDrag({ x: 300, y: 500 }, { x: 100, y: 600 }, 10);
    expect(typedBox(opening, 'Hello', 10, LETTER, true)).toEqual([100, 500, 300, 600]);
  });

  it('grows down past the drag to hold its lines', () => {
    const opening = openByDrag({ x: 100, y: 600 }, { x: 130, y: 595 }, 10);
    const [, bottom, right] = typedBox(opening, 'Hello Hello Hello', 10, LETTER, true);
    expect(right).toBe(130);
    expect(bottom).toBeCloseTo(600 - THREE_LINES);
  });

  it('is never narrower than one character', () => {
    expect(openByDrag({ x: 100, y: 600 }, { x: 101, y: 500 }, 10).width).toBe(
      10 + 2 * PDF_TEXT_PADDING_PT,
    );
  });
});

describe('typedOf', () => {
  it('makes nothing of nothing but spaces', () => {
    expect(typedOf(openByPress('text', { x: 1, y: 700 }, LETTER), ' \n ', 10, LETTER)).toBeNull();
  });

  it('makes a Text of its narrowed box and words', () => {
    expect(typedOf(openByPress('text', { x: 100, y: 700 }, LETTER), 'Hello', 10, LETTER)).toEqual({
      kind: 'text',
      rect: [100, 700 - ONE_LINE, 100 + HELLO_BOX, 700],
      words: 'Hello',
      size: 10,
      callout: null,
    });
  });

  it('hangs a Callout’s box from its top right where what is meant lies to the right, its line to the near side', () => {
    const opening = openByPress('callout', { x: 300, y: 700 }, LETTER, { x: 500, y: 600 });
    const made = typedOf(opening, 'Hello', 10, LETTER)!;
    expect(made.rect).toEqual([300 - HELLO_BOX, 700 - ONE_LINE, 300, 700]);
    expect(made.callout).toEqual([
      500,
      600,
      300 + PDF_CALLOUT_KNEE_PT,
      700 - ONE_LINE / 2,
      300,
      700 - ONE_LINE / 2,
    ]);
  });
});

describe('a box opened at its own size and in its own font (fields.md "Placing a fill mark": Text)', () => {
  it('sets its words at its size and in its font, whatever the tool\u2019s size', () => {
    const opening = {
      ...openByPress('text', { x: 100, y: 700 }, LETTER),
      size: 20,
      font: 'Roboto Mono',
    };
    const made = typedOf(opening, 'Hello', 10, LETTER)!;
    expect(made).toMatchObject({ size: 20, font: 'Roboto Mono' });
    // Five fixed-pitch characters at 20 points: wider than Helvetica's at 10, its line 1.2 times 20 high.
    expect(made.rect[2] - made.rect[0]).toBeGreaterThan(HELLO_BOX * 2);
    expect(made.rect[3] - made.rect[1]).toBeCloseTo(2 * PDF_TEXT_PADDING_PT + 24);
  });

  it('makes a Text in that font', () => {
    const doc = PdfLiveChanges.load();
    const typed: Typed = {
      kind: 'text',
      rect: [10, 20, 110, 70],
      words: 'Ref',
      size: 9,
      callout: null,
      font: 'Roboto Mono',
    };
    expect(addTyped(doc, { page, stored }, typed, by('f1')).ok).toBe(true);
    expect(PdfLiveChanges.marks(doc)[0]).toMatchObject({ font: 'Roboto Mono', size: 9 });
  });
});

describe('addTyped', () => {
  const text = (over: Partial<Typed> = {}): Typed => ({
    kind: 'text',
    rect: [10, 20, 110, 70],
    words: 'Check',
    size: 12,
    callout: null,
    ...over,
  });

  it('makes the mark in the look given, as one change that names the stored file', () => {
    const doc = PdfLiveChanges.load();
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    expect(addTyped(doc, { page, stored }, text(), by('t1')).ok).toBe(true);
    expect(PdfLiveChanges.marks(doc)).toEqual([
      {
        id: 't1',
        kind: 'text',
        page,
        rect: [10, 20, 110, 70],
        words: 'Check',
        size: 12,
        ...TYPED_LOOK,
        author: 'Ada',
        createdAt: T,
        modifiedAt: T,
      },
    ]);
    expect(PdfLiveChanges.stored(doc)).toEqual(stored);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('makes a Callout with its line, beside a mark made before it', () => {
    const doc = PdfLiveChanges.load();
    const callout = [0, 0, 1, 1, 10, 45] as const;
    addTyped(doc, { page, stored }, text(), by('a1'));
    addTyped(doc, { page, stored }, text({ kind: 'callout', callout }), by('c1'));
    expect(PdfLiveChanges.marks(doc)[1]).toMatchObject({ kind: 'callout', callout });
  });

  it('makes nothing of a Callout with no line, or of words no mark holds', () => {
    const doc = PdfLiveChanges.load();
    expect(addTyped(doc, { page, stored }, text({ kind: 'callout' }), by('c1'))).toEqual({
      ok: false,
      reason: 'no_words',
    });
    expect(addTyped(doc, { page, stored }, text({ words: '  ' }), by('t1'))).toEqual({
      ok: false,
      reason: 'no_words',
    });
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('is refused past PDF_MAX_MARKS', () => {
    const doc = PdfLiveChanges.load();
    doc.transact(() => {
      const marks = doc.getMap('marks');
      for (let n = 0; n < PDF_MAX_MARKS; n += 1) marks.set(`m${n}`, 1);
    });
    expect(addTyped(doc, { page, stored }, text(), by('one-more'))).toEqual({
      ok: false,
      reason: 'pdf_too_many_marks',
    });
  });
});

// live-editing-and-storage.md "A mark as it is made": the words relayed as they are typed.
describe('changeTyped', () => {
  const text = (over: Partial<Typed> = {}): Typed => ({
    kind: 'text',
    rect: [10, 20, 110, 70],
    words: 'C',
    size: 12,
    callout: null,
    ...over,
  });

  it('changes the words, the box and a Callout’s line of the mark being typed, as the person', () => {
    const doc = PdfLiveChanges.load();
    addTyped(
      doc,
      { page, stored },
      text({ kind: 'callout', callout: [0, 0, 1, 1, 10, 45] }),
      by('c1'),
    );
    const origins: unknown[] = [];
    doc.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    changeTyped(
      doc,
      'c1',
      text({
        kind: 'callout',
        words: 'Check',
        rect: [10, 20, 140, 70],
        callout: [0, 0, 2, 2, 10, 45],
      }),
    );
    expect(PdfLiveChanges.mark(doc, 'c1')).toMatchObject({
      words: 'Check',
      rect: [10, 20, 140, 70],
      callout: [0, 0, 2, 2, 10, 45],
    });
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('leaves a Text without a line', () => {
    const doc = PdfLiveChanges.load();
    addTyped(doc, { page, stored }, text(), by('t1'));
    changeTyped(doc, 't1', text({ words: 'Check' }));
    expect(PdfLiveChanges.mark(doc, 't1')).not.toHaveProperty('callout');
    expect(PdfLiveChanges.mark(doc, 't1')).toMatchObject({ words: 'Check' });
  });
});

// fields.md "Comb spacing": a combed box is as wide as its letters' cells, a cell more for the next while typed in;
// its letters are spaced to its comb on average while typed; the Text it makes holds the comb.
describe('a box opened combed', () => {
  const opening = {
    ...openByPress('text', { x: 100, y: 700 }, LETTER),
    narrows: false,
    size: 10,
    comb: 16,
  };

  it('is a cell a letter once typed, and a cell more while typed in', () => {
    expect(typedBox(opening, '', 10, LETTER, false)).toEqual([100, 700 - ONE_LINE, 116, 700]);
    expect(typedBox(opening, 'AB1', 10, LETTER, false)[2]).toBe(100 + 4 * 16);
    expect(typedBox(opening, 'AB1', 10, LETTER, true)[2]).toBe(100 + 3 * 16);
    expect(typedBox(opening, 'AB1\nC', 10, LETTER, true)[1]).toBeCloseTo(
      700 - (2 * PDF_TEXT_PADDING_PT + 2 * TYPED_LINE_HEIGHT * 10),
    );
  });

  it('makes a Text that holds its comb, and a Callout none', () => {
    expect(typedOf(opening, 'AB', 12, LETTER)).toMatchObject({
      comb: 16,
      rect: [100, 700 - ONE_LINE, 132, 700],
    });
    expect(typedOf({ ...opening, kind: 'callout' }, 'AB', 12, LETTER)).not.toHaveProperty('comb');
    const doc = PdfLiveChanges.load();
    const typed = typedOf(opening, 'AB', 12, LETTER)!;
    expect(addTyped(doc, { page, stored }, typed, by('c1')).ok).toBe(true);
    expect(PdfLiveChanges.marks(doc)[0]).toMatchObject({ comb: 16 });
  });

  it('spaces its letters to the comb less their mean width, half that before the first', () => {
    // "nn" in Helvetica at 10: 5.56 points each.
    expect(combSpacing(opening, 'nn', 10)).toEqual({
      after: expect.closeTo(16 - 5.56, 6),
      before: expect.closeTo((16 - 5.56) / 2, 6),
    });
    expect(combSpacing(openByPress('text', { x: 1, y: 1 }, LETTER), 'nn', 10)).toBeNull();
  });
});

// marks.md "On a page the file turns": a Text or a Callout typed on the page as it reads stands at the page's turn; a
// Callout's line keeps the points it joins.
describe('typedOnPage', () => {
  const LETTER_PAGE: Box = [0, 0, 612, 792];
  const typedText = {
    kind: 'text' as const,
    rect: [100, 600, 260, 640] as Box,
    words: 'Upright',
    size: 12,
    callout: null,
  };

  it('is what was typed on a page the file does not turn', () => {
    expect(typedOnPage(PageReading.of(LETTER_PAGE, 0), typedText)).toBe(typedText);
  });

  it.each([90, 180, 270])('stands at the page’s turn, its box as it read: %i', (turn) => {
    const reading = PageReading.of(LETTER_PAGE, turn);
    const placed = typedOnPage(reading, typedText);
    expect(placed.turn).toBe(turn);
    expect(placed.rect[2] - placed.rect[0]).toBeCloseTo(160, 9);
    expect(placed.rect[3] - placed.rect[1]).toBeCloseTo(40, 9);
    const middle = PageReading.toPage(reading, { x: 180, y: 620 });
    expect((placed.rect[0] + placed.rect[2]) / 2).toBeCloseTo(middle.x, 9);
    expect((placed.rect[1] + placed.rect[3]) / 2).toBeCloseTo(middle.y, 9);
  });

  it.each([90, 180, 270])('takes a Callout’s line onto the page: %i', (turn) => {
    const reading = PageReading.of(LETTER_PAGE, turn);
    const tip = { x: 40, y: 500 };
    const callout = TypedLayout.calloutLine(tip, typedText.rect);
    const placed = typedOnPage(reading, { ...typedText, kind: 'callout', callout });
    const onPage = PageReading.toPage(reading, tip);
    expect(placed.callout![0]).toBeCloseTo(onPage.x, 9);
    expect(placed.callout![1]).toBeCloseTo(onPage.y, 9);
    // The same line as the Callout standing turned runs from its tip.
    MarkTurn.calloutLine(onPage, placed.rect, placed.turn).forEach((n, at) =>
      expect(placed.callout![at]).toBeCloseTo(n, 9),
    );
  });

  it('makes the mark standing at that turn', () => {
    const doc = PdfLiveChanges.load();
    const reading = PageReading.of(LETTER_PAGE, 90);
    const made = addTyped(
      doc,
      { page: PageName.ofObject(3), stored: { blob: 'ab'.repeat(32) as BlobKey, pages: 1 } },
      typedOnPage(reading, typedText),
      { author: 'Ada', now: 1, id: 't1', look: { colour: '#d93025', opacity: 1 } },
    );
    expect(made.ok && made.mark).toMatchObject({ kind: 'text', turn: 90 });
  });
});
