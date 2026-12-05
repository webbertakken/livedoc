import { describe, expect, it } from 'vitest';
import {
  PDF_FILL_BOX_MAX_PT,
  PDF_DRAWING_MAX_POINTS,
  PDF_MARK_MAX_QUADS,
  PDF_MARK_SUBJECT_MAX_CHARS,
  PDF_MARK_TEXT_MAX_CHARS,
  PDF_MARK_WIDTH_MAX_PT,
  PDF_MARK_WIDTH_MIN_PT,
  PDF_PINNED_FILE_MAX_BYTES,
  PDF_POLYGON_MAX_CORNERS,
  PDF_STAMP_LINE_MAX_CHARS,
  PDF_TEXT_SIZE_MAX_PT,
  PDF_TEXT_SIZE_MIN_PT,
} from './limits';
import {
  LINE_ENDS,
  LINE_STYLES,
  TEXT_ALIGNS,
  MARK_KIND_LABELS,
  Mark,
  type DrawingInput,
  type HighlightInput,
  type LineInput,
  type Quad,
  type CalloutInput,
  type PolyInput,
  type ShapeInput,
  type NoteInput,
  type InsertInput,
  type PinnedFileInput,
  type StampInput,
  type TextBoxInput,
} from './mark';

const QUAD: Quad = [72, 716, 300, 716, 72, 700, 300, 700];
const input = (over: Partial<HighlightInput> = {}): HighlightInput => ({
  id: 'mark-1',
  page: 'p:4',
  quads: [QUAD],
  text: 'Trace-based compilation',
  colour: '#fdf1a9',
  opacity: 1,
  author: 'Ada',
  createdAt: 1_795_000_000_000,
  ...over,
});

describe('Mark', () => {
  it('makes a highlight over the quads given', () => {
    expect(Mark.highlight(input())).toEqual({
      ...input(),
      kind: 'highlight',
      modifiedAt: 1_795_000_000_000,
    });
  });

  it('reads back what it made, unchanged', () => {
    const mark = Mark.highlight(input());
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
  });

  it('carries its author key, read back; a key not of the form reads as none', () => {
    const key = 'k-ada';
    const mark = Mark.highlight({ ...input(), ...Mark.keyed(key) })!;
    expect(mark.authorKey).toBe(key);
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    for (const bad of ['', 'a b', 'k'.repeat(65), 7])
      expect(Mark.parse({ ...mark, authorKey: bad })).not.toHaveProperty('authorKey');
    expect(Mark.keyed(null)).toEqual({});
  });

  // marks.md "Changing a mark": Group.
  it('carries its group, read back; a group not of an id’s form reads as none, the mark kept', () => {
    const mark = Mark.highlight({ ...input(), group: 'g-1' })!;
    expect(mark.group).toBe('g-1');
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    for (const bad of ['', 'a b', 'g'.repeat(65), 7, null])
      expect(Mark.parse({ ...mark, group: bad })).not.toHaveProperty('group');
  });

  // marks.md "Changing a mark": Properties, the subject.
  it('carries its subject, trimmed and cut to PDF_MARK_SUBJECT_MAX_CHARS; a blank one reads as none', () => {
    const mark = Mark.highlight({ ...input(), subject: '  Check the date ' })!;
    expect(mark.subject).toBe('Check the date');
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(
      Mark.parse({ ...mark, subject: 'x'.repeat(PDF_MARK_SUBJECT_MAX_CHARS + 9) }),
    ).toMatchObject({
      subject: 'x'.repeat(PDF_MARK_SUBJECT_MAX_CHARS),
    });
    for (const bad of ['', '   ', 7, null])
      expect(Mark.parse({ ...mark, subject: bad })).not.toHaveProperty('subject');
  });

  it('is own to the key it carries alone; no key owns nothing', () => {
    const mine = Mark.highlight({ ...input(), ...Mark.keyed('k1') })!;
    const none = Mark.highlight(input())!;
    expect(Mark.isOwn(mine, 'k1')).toBe(true);
    expect(Mark.isOwn(mine, 'k2')).toBe(false);
    expect(Mark.isOwn(mine, null)).toBe(false);
    expect(Mark.isOwn(none, null)).toBe(false);
  });

  it('measures the rectangle that holds every quad', () => {
    const mark = Mark.highlight(input({ quads: [QUAD, [72, 698, 180, 698, 72, 682, 180, 682]] }))!;
    expect(Mark.bounds(mark)).toEqual([72, 682, 300, 716]);
  });

  it('cuts text and a name past their limits rather than refusing the mark', () => {
    const mark = Mark.highlight(
      input({ text: 'x'.repeat(PDF_MARK_TEXT_MAX_CHARS + 5), author: 'n'.repeat(300) }),
    )!;
    expect(mark.text).toHaveLength(PDF_MARK_TEXT_MAX_CHARS);
    expect(mark.author).toHaveLength(255);
  });

  it.each(['o:12', 'a1b2c3d4-e5f6.7', '{5F3C9A1E-0B2D-4E8F-9A7C-1D2E3F4A5B6C}'])(
    'holds a file mark’s own id, %s',
    (id) => {
      expect(Mark.parse({ ...Mark.highlight(input()), id })?.id).toBe(id);
    },
  );

  it.each([
    ['no value', null],
    ['a string', 'highlight'],
    ['an id with a space', { id: 'a b' }],
    ['an id with a quote', { id: 'a"b' }],
    ['an id longer than an id holds', { id: 'x'.repeat(65) }],
    ['an unknown kind', { kind: 'laser' }],
    ['a page that is no name', { page: 'page 4' }],
    ['no quads', { quads: [] }],
    ['quads that are no list', { quads: 'all' }],
    ['a quad of seven numbers', { quads: [[1, 2, 3, 4, 5, 6, 7]] }],
    ['a quad that is not finite', { quads: [[1, 2, 3, 4, 5, 6, 7, Number.NaN]] }],
    ['a quad far off any page', { quads: [[1e9, 2, 3, 4, 5, 6, 7, 8]] }],
    [
      'more quads than one mark holds',
      { quads: Array.from({ length: PDF_MARK_MAX_QUADS + 1 }, () => QUAD) },
    ],
    ['text that is no string', { text: 7 }],
    ['an author that is no string', { author: null }],
    ['a colour that is no hex', { colour: 'yellow' }],
    ['an opacity under a tenth', { opacity: 0.05 }],
    ['an opacity over one', { opacity: 1.5 }],
    ['an opacity that is no number', { opacity: '1' }],
    ['a time that is no whole number', { createdAt: 1.5 }],
    ['a time before the epoch', { modifiedAt: -1 }],
  ])('refuses %s', (_name, over) => {
    const value =
      over === null || typeof over === 'string' ? over : { ...Mark.highlight(input()), ...over };
    expect(Mark.parse(value)).toBeNull();
  });
});

// marks.md "Making a mark": A Drawing, its strokes checked and bounded as every mark's geometry is.
describe('a Drawing', () => {
  const drawing = (over: Record<string, unknown> = {}) => ({
    id: 'd1',
    page: 'p:4',
    strokes: [
      [100, 600, 150, 650],
      [10, 10],
    ],
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    ...over,
  });

  it('is made of its strokes, read back unchanged, bounded by every point', () => {
    const mark = Mark.drawing(drawing() as unknown as DrawingInput)!;
    expect(mark).toEqual({ ...drawing(), kind: 'drawing', modifiedAt: 1_795_000_000_000 });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([10, 10, 150, 650]);
    expect(Mark.points(mark)).toBe(3);
    expect(Mark.isText(mark)).toBe(false);
  });

  it.each([
    ['no strokes', { strokes: [] }],
    ['strokes that are no list', { strokes: 'all' }],
    ['a stroke of one number', { strokes: [[1]] }],
    ['a stroke of an odd count', { strokes: [[1, 2, 3]] }],
    ['a point far off any page', { strokes: [[1e9, 2]] }],
    ['a point that is not finite', { strokes: [[Number.NaN, 2]] }],
    [
      'more points than one Drawing holds',
      { strokes: [Array.from({ length: (PDF_DRAWING_MAX_POINTS + 1) * 2 }, () => 1)] },
    ],
    ['no width', { width: undefined }],
    ['a width too thin', { width: PDF_MARK_WIDTH_MIN_PT / 2 }],
    ['a width too wide', { width: PDF_MARK_WIDTH_MAX_PT + 1 }],
    ['an author that is no string', { author: 7 }],
  ])('refuses %s', (_, over) => {
    expect(Mark.parse({ ...drawing(over), kind: 'drawing', modifiedAt: 0 })).toBeNull();
  });
});

// marks.md "Making a mark": a Line or an Arrow is its two ends; a Rectangle or an Ellipse the box a drag spans.
describe('a line or a shape', () => {
  const base = {
    id: 's1',
    page: 'p:4',
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  };
  const line = (over: Record<string, unknown> = {}) => ({
    ...base,
    line: [100, 600, 200, 650],
    ...over,
  });
  const shape = (over: Record<string, unknown> = {}) => ({
    ...base,
    rect: [100, 600, 200, 650],
    ...over,
  });

  it.each(['line', 'arrow'] as const)('makes a %s of its two ends, read back unchanged', (kind) => {
    const mark = Mark.line(kind, line() as unknown as LineInput)!;
    expect(mark).toEqual({ ...line(), kind, modifiedAt: base.createdAt });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(
      Mark.bounds(Mark.line(kind, line({ line: [200, 650, 100, 600] }) as unknown as LineInput)!),
    ).toEqual([100, 600, 200, 650]);
    expect(Mark.isText(mark)).toBe(false);
  });

  it.each(['rectangle', 'ellipse'] as const)(
    'makes a %s of its box, read back unchanged',
    (kind) => {
      const mark = Mark.shape(kind, shape() as unknown as ShapeInput)!;
      expect(mark).toEqual({ ...shape(), kind, modifiedAt: base.createdAt });
      expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
      expect(Mark.bounds(mark)).toEqual([100, 600, 200, 650]);
    },
  );

  it.each([
    ['no ends', { line: undefined }],
    ['three numbers', { line: [1, 2, 3] }],
    ['an end far off any page', { line: [1e9, 2, 3, 4] }],
    ['a width too wide', { width: PDF_MARK_WIDTH_MAX_PT + 1 }],
  ])('refuses a line of %s', (_, over) => {
    expect(Mark.parse({ ...line(over), kind: 'arrow', modifiedAt: 0 })).toBeNull();
  });

  it.each([
    ['no box', { rect: undefined }],
    ['a box of five numbers', { rect: [1, 2, 3, 4, 5] }],
    ['a box turned inside out', { rect: [200, 600, 100, 650] }],
    ['a box upside down', { rect: [100, 650, 200, 600] }],
    ['a box that is not finite', { rect: [100, 600, Number.NaN, 650] }],
    ['a width too thin', { width: PDF_MARK_WIDTH_MIN_PT / 2 }],
  ])('refuses a shape of %s', (_, over) => {
    expect(Mark.parse({ ...shape(over), kind: 'ellipse', modifiedAt: 0 })).toBeNull();
  });
});

// marks.md "Kinds": a Text and a Callout are words typed straight onto the page, in a box; a Callout's line points.
describe('a Text or a Callout', () => {
  const text = (over: Record<string, unknown> = {}) => ({
    id: 't1',
    page: 'p:4',
    rect: [100, 600, 200, 650],
    words: 'Check this figure',
    size: 12,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    ...over,
  });
  const CALLOUT = [40, 500, 88, 625, 100, 625] as const;

  it('makes a Text of its box and words, read back unchanged', () => {
    const mark = Mark.text(text() as unknown as TextBoxInput)!;
    expect(mark).toEqual({ ...text(), kind: 'text', modifiedAt: text().createdAt });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([100, 600, 200, 650]);
    expect(Mark.isTyped(mark)).toBe(true);
    expect(Mark.isText(mark)).toBe(false);
  });

  it('makes a Callout whose bounds take in its line', () => {
    const mark = Mark.callout(text({ callout: CALLOUT }) as unknown as CalloutInput)!;
    expect(mark.kind).toBe('callout');
    expect(mark.callout).toEqual(CALLOUT);
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([40, 500, 200, 650]);
  });

  // marks.md "Changing a mark": Format > Align text; until one is chosen, the words' own.
  it('holds an alignment once chosen, and none until then', () => {
    for (const align of TEXT_ALIGNS) {
      const mark = Mark.text(text({ align }) as unknown as TextBoxInput)!;
      expect(mark.align).toBe(align);
      expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    }
    expect(Mark.text(text({ align: null }) as unknown as TextBoxInput)).not.toHaveProperty('align');
    expect(Mark.parse({ ...text({ align: 'middle' }), kind: 'text', modifiedAt: 0 })).toBeNull();
  });

  // marks.md "Changing a mark": the selected Texts' and Callouts' font.
  it('holds a font of the Font menu, in its own spelling, and none for any other', () => {
    const mark = Mark.text(text({ font: 'lora' }) as unknown as TextBoxInput)!;
    expect(mark.font).toBe('Lora');
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    for (const font of [null, 'Arial', 7])
      expect(Mark.text(text({ font }) as unknown as TextBoxInput)).not.toHaveProperty('font');
  });

  // fields.md "Comb spacing": a Text may be combed, its comb a cell's width; a Callout never is.
  it('holds a Text’s comb, a cell’s width, and none on a Callout or out of range', () => {
    const mark = Mark.text(text({ comb: 14 }) as unknown as TextBoxInput)!;
    expect(mark.comb).toBe(14);
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    for (const comb of [null, 0, -3, Number.NaN, PDF_FILL_BOX_MAX_PT + 1, '14'])
      expect(Mark.text(text({ comb }) as unknown as TextBoxInput)).not.toHaveProperty('comb');
    const callout = Mark.callout(text({ callout: CALLOUT, comb: 14 }) as unknown as CalloutInput);
    expect(callout).not.toHaveProperty('comb');
  });

  it('cuts words past their limit rather than refusing the mark', () => {
    const long = 'w'.repeat(PDF_MARK_TEXT_MAX_CHARS + 5);
    expect(Mark.text(text({ words: long }) as unknown as TextBoxInput)!.words).toHaveLength(
      PDF_MARK_TEXT_MAX_CHARS,
    );
  });

  it.each([
    ['no words', { words: '' }],
    ['only spaces', { words: '  \n ' }],
    ['words that are no string', { words: 42 }],
    ['a size too small', { size: PDF_TEXT_SIZE_MIN_PT / 2 }],
    ['a size too large', { size: PDF_TEXT_SIZE_MAX_PT + 1 }],
    ['no box', { rect: undefined }],
    ['a box turned inside out', { rect: [200, 600, 100, 650] }],
    ['a box upside down', { rect: [100, 650, 200, 600] }],
  ])('refuses a Text of %s', (_, over) => {
    expect(Mark.parse({ ...text(over), kind: 'text', modifiedAt: 0 })).toBeNull();
  });

  it.each([
    ['no line', {}],
    ['a line of four numbers', { callout: [1, 2, 3, 4] }],
    ['a line far off any page', { callout: [1e9, 2, 3, 4, 5, 6] }],
  ])('refuses a Callout of %s', (_, over) => {
    expect(Mark.parse({ ...text(over), kind: 'callout', modifiedAt: 0 })).toBeNull();
  });
});

// marks.md "Stamps": a stamp is ready-made words in a box, fixed when placed.
describe('a stamp', () => {
  const stamp = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    page: 'p:4',
    rect: [100, 600, 220, 637],
    stamp: 'approved-by',
    lines: ['APPROVED', 'by Ada Lovelace, 21 Nov 2026, 14:02'],
    colour: '#086f1e',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    ...over,
  });

  it('makes a stamp of its box and lines, read back unchanged, bounded by its box', () => {
    const mark = Mark.stamp(stamp() as unknown as StampInput)!;
    expect(mark).toEqual({ ...stamp(), kind: 'stamp', modifiedAt: stamp().createdAt });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([100, 600, 220, 637]);
    expect(Mark.isTyped(mark)).toBe(false);
  });

  it('takes a stamp LiveDoc does not draw, so a person’s own fits', () => {
    expect(
      Mark.stamp(stamp({ stamp: 'my-own-7', lines: ['PAID'] }) as unknown as StampInput),
    ).not.toBeNull();
  });

  it.each([
    ['no lines', { lines: [] }],
    ['four lines', { lines: ['A', 'B', 'C', 'D'] }],
    ['a line of only spaces', { lines: ['APPROVED', '  '] }],
    ['a line that is no string', { lines: [7] }],
    ['lines that are no list', { lines: 'APPROVED' }],
    ['a line past its limit', { lines: ['A'.repeat(PDF_STAMP_LINE_MAX_CHARS + 1)] }],
    ['no stamp', { stamp: undefined }],
    ['a stamp id out of bounds', { stamp: 'Approved by me' }],
    ['no box', { rect: undefined }],
    ['a box with no width', { rect: [100, 600, 100, 637] }],
    ['a box with no height', { rect: [100, 600, 220, 600] }],
  ])('refuses a stamp of %s', (_, over) => {
    expect(Mark.parse({ ...stamp(over), kind: 'stamp', modifiedAt: 0 })).toBeNull();
  });

  // custom-stamps.md "Placing one": a custom stamp's mark names its picture.
  const CUSTOM = 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a';
  const picture = { key: 'b'.repeat(64), type: 'png', width: 400, height: 200 };

  it('keeps a custom stamp’s picture, read back unchanged', () => {
    const mark = Mark.stamp(
      stamp({ stamp: CUSTOM, lines: ['Paid'], picture }) as unknown as StampInput,
    )!;
    expect(mark.picture).toEqual(picture);
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
  });

  it('reads no picture on a stamp that is not custom, or one not whole', () => {
    expect(Mark.stamp(stamp({ picture }) as unknown as StampInput)!.picture).toBeUndefined();
    const broken = { ...picture, type: 'gif' };
    expect(
      Mark.stamp(stamp({ stamp: CUSTOM, picture: broken }) as unknown as StampInput)!.picture,
    ).toBeUndefined();
  });

  // signing.md "Drawn signatures": In the file, a stamp mark with signing set.
  it('keeps a drawn signature’s kind on a custom stamp with its picture', () => {
    const signed = { stamp: CUSTOM, lines: ['Signature'], picture, signing: 'signature' };
    const mark = Mark.stamp(stamp(signed) as unknown as StampInput)!;
    expect(mark.signing).toBe('signature');
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
  });

  it('reads no drawn signature on a stamp without a picture, or of another kind', () => {
    expect(
      Mark.stamp(stamp({ signing: 'signature' }) as unknown as StampInput)!.signing,
    ).toBeUndefined();
    expect(
      Mark.stamp(stamp({ stamp: CUSTOM, picture, signing: 'autograph' }) as unknown as StampInput)!
        .signing,
    ).toBeUndefined();
  });

  it("keeps a dynamic stamp of three lines, its third the stamper's identity", () => {
    const lines = ['APPROVED', 'by Ada', 'Chief Engineer, Analytical Ltd'];
    expect(Mark.stamp(stamp({ lines }) as unknown as StampInput)!.lines).toEqual(lines);
  });

  it('keeps a line at its limit', () => {
    const line = 'A'.repeat(PDF_STAMP_LINE_MAX_CHARS);
    expect(Mark.stamp(stamp({ lines: [line] }) as unknown as StampInput)!.lines).toEqual([line]);
  });
});

// marks.md "Changing a mark": a line's style (Format > Line style) and a Rectangle's or an Ellipse's fill.
describe('a line style and a fill', () => {
  const base = {
    id: 'm1',
    page: 'p:4',
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    modifiedAt: 1_795_000_000_000,
  };
  const marks = {
    drawing: { ...base, kind: 'drawing', strokes: [[1, 2, 3, 4]] },
    line: { ...base, kind: 'line', line: [1, 2, 3, 4] },
    arrow: { ...base, kind: 'arrow', line: [1, 2, 3, 4] },
    rectangle: { ...base, kind: 'rectangle', rect: [1, 2, 3, 4] },
    ellipse: { ...base, kind: 'ellipse', rect: [1, 2, 3, 4] },
  };

  it.each(Object.entries(marks))('reads back a %s’s line style', (_, mark) => {
    for (const lineStyle of LINE_STYLES.filter((style) => style !== 'solid'))
      expect(Mark.parse({ ...mark, lineStyle })).toEqual({ ...mark, lineStyle });
  });

  it('holds Solid as no style at all, so a solid line reads as one always did', () => {
    expect(Mark.parse({ ...marks.line, lineStyle: 'solid' })).toEqual(marks.line);
    expect(Mark.parse({ ...marks.line, lineStyle: null })).toEqual(marks.line);
  });

  it('refuses a style it does not know', () => {
    expect(Mark.parse({ ...marks.line, lineStyle: 'wavy' })).toBeNull();
  });

  it.each(['rectangle', 'ellipse'] as const)(
    'reads back a %s’s fill; none where it is null',
    (kind) => {
      expect(Mark.parse({ ...marks[kind], fill: '#fdf1a9' })).toEqual({
        ...marks[kind],
        fill: '#fdf1a9',
      });
      expect(Mark.parse({ ...marks[kind], fill: null })).toEqual(marks[kind]);
      expect(Mark.parse({ ...marks[kind], fill: 'yellow' })).toBeNull();
    },
  );

  it('keeps no style or fill on a kind that has none', () => {
    const highlight = { ...base, kind: 'highlight', quads: [QUAD], text: 'x' };
    delete (highlight as Record<string, unknown>).width;
    expect(Mark.parse({ ...highlight, lineStyle: 'dashed', fill: '#fdf1a9' })).toEqual(highlight);
    expect(Mark.parse({ ...marks.line, fill: '#fdf1a9' })).toEqual(marks.line);
  });
});

// marks.md "Changing a mark": a Line's and an Arrow's second end (Format > Line ends).
describe('a line end', () => {
  const base = {
    id: 'm1',
    page: 'p:4',
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    modifiedAt: 1_795_000_000_000,
    line: [1, 2, 3, 4],
  };

  it('reads back every end on a Line and an Arrow', () => {
    for (const kind of ['line', 'arrow'] as const)
      for (const lineEnd of LINE_ENDS.filter((end) => end !== Mark.firstEnd(kind)))
        expect(Mark.parse({ ...base, kind, lineEnd })).toEqual({ ...base, kind, lineEnd });
  });

  it('holds a kind’s own end as none at all, so a Line and an Arrow read as they always did', () => {
    expect(Mark.firstEnd('line')).toBe('none');
    expect(Mark.firstEnd('arrow')).toBe('open-arrow');
    expect(Mark.parse({ ...base, kind: 'line', lineEnd: 'none' })).toEqual({
      ...base,
      kind: 'line',
    });
    expect(Mark.parse({ ...base, kind: 'arrow', lineEnd: 'open-arrow' })).toEqual({
      ...base,
      kind: 'arrow',
    });
    expect(Mark.parse({ ...base, kind: 'arrow', lineEnd: null })).toEqual({
      ...base,
      kind: 'arrow',
    });
  });

  it('refuses an end it does not know', () => {
    expect(Mark.parse({ ...base, kind: 'line', lineEnd: 'slash' })).toBeNull();
  });
});

// marks.md "Making a mark": a Polygon, a Cloud and Connected lines are their corners.
describe('a Polygon, a Cloud or Connected lines', () => {
  const base = {
    id: 'p1',
    page: 'p:4',
    width: 2,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
  };
  const corners = [100, 600, 200, 650, 150, 700];
  const poly = (over: Record<string, unknown> = {}) => ({ ...base, corners, ...over });

  it.each(['polygon', 'cloud', 'polyline'] as const)(
    'makes a %s of its corners, read back unchanged',
    (kind) => {
      const mark = Mark.poly(kind, poly() as unknown as PolyInput)!;
      expect(mark).toEqual({ ...poly(), kind, modifiedAt: base.createdAt });
      expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
      expect(Mark.bounds(mark)).toEqual([100, 600, 200, 700]);
      expect(Mark.isPoly(mark)).toBe(true);
    },
  );

  it('keeps a Polygon’s fill and Connected lines’ last end, and neither of the other', () => {
    expect(Mark.poly('cloud', poly({ fill: '#ffeeaa' }) as unknown as PolyInput)).toMatchObject({
      fill: '#ffeeaa',
    });
    expect(
      Mark.poly('polyline', poly({ lineEnd: 'open-arrow' }) as unknown as PolyInput),
    ).toMatchObject({ lineEnd: 'open-arrow' });
    expect(
      Mark.poly('polyline', poly({ lineEnd: 'none' }) as unknown as PolyInput),
    ).not.toHaveProperty('lineEnd');
    expect(
      Mark.parse({ ...poly({ fill: '#ffeeaa' }), kind: 'polyline', modifiedAt: 0 }),
    ).toBeNull();
    expect(
      Mark.parse({ ...poly({ lineEnd: 'arrow' }), kind: 'polygon', modifiedAt: 0 }),
    ).toBeNull();
  });

  it('takes Connected lines of two corners, and no Polygon of fewer than three', () => {
    expect(
      Mark.poly('polyline', poly({ corners: [1, 1, 50, 50] }) as unknown as PolyInput),
    ).not.toBeNull();
    expect(
      Mark.poly('polygon', poly({ corners: [1, 1, 50, 50] }) as unknown as PolyInput),
    ).toBeNull();
  });

  it.each([
    ['no corners', { corners: undefined }],
    ['an odd count', { corners: [1, 2, 3, 4, 5] }],
    ['one corner', { corners: [1, 2] }],
    ['a corner far off any page', { corners: [1e9, 2, 3, 4, 5, 6] }],
    [
      'too many corners',
      { corners: Array.from({ length: 2 * (PDF_POLYGON_MAX_CORNERS + 1) }, (_, at) => at) },
    ],
    ['a fill that is no colour', { fill: 'red' }],
  ])('refuses %s', (_, over) => {
    expect(Mark.parse({ ...poly(over), kind: 'cloud', modifiedAt: 0 })).toBeNull();
  });
});

// marks.md "Changing a mark": Rotate. A stamp, a Text, a Rectangle and an Ellipse hold a whole angle, 1 to 359.
describe('a mark’s angle', () => {
  const shared = {
    id: 'm1',
    page: 'p:4',
    rect: [100, 600, 200, 650],
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: 1,
    modifiedAt: 1,
  };
  const kinds = {
    stamp: { ...shared, kind: 'stamp', stamp: 'approved', lines: ['APPROVED'] },
    text: { ...shared, kind: 'text', words: 'Hi', size: 12 },
    rectangle: { ...shared, kind: 'rectangle', width: 2 },
    ellipse: { ...shared, kind: 'ellipse', width: 2 },
  };

  it('is held by a stamp, a Text, a Rectangle and an Ellipse, read back unchanged', () => {
    Object.values(kinds).forEach((value) => {
      const mark = Mark.parse({ ...value, turn: 30 })!;
      expect(mark).toMatchObject({ turn: 30 });
      expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
      expect(Mark.turns(mark)).toBe('box');
    });
  });

  it('reads 0 as upright, and refuses an angle that is not whole or out of 1 to 359', () => {
    expect(Mark.parse({ ...kinds.rectangle, turn: 0 })).not.toHaveProperty('turn');
    [30.5, 360, -30, '30', Number.NaN].forEach((turn) =>
      expect(Mark.parse({ ...kinds.text, turn })).toBeNull(),
    );
  });

  // marks.md "On a page the file turns": a Callout stands at its page's turn, yet is never turned by a person.
  it('is carried by a Callout, which is still not turned', () => {
    const callout = Mark.parse({
      ...kinds.text,
      kind: 'callout',
      callout: [40, 500, 88, 625, 100, 625],
      turn: 90,
    })!;
    expect(callout).toHaveProperty('turn', 90);
    expect(Mark.turns(callout)).toBeNull();
    expect(Mark.stands(callout)).toBe(true);
  });
});

// marks.md "Kinds", "Making a mark": a Note is a glyph in a box, Comment until another glyph is chosen.
describe('a Note', () => {
  const note = (over: Record<string, unknown> = {}) => ({
    id: 'n1',
    page: 'p:4',
    rect: [100, 600, 120, 620],
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    ...over,
  });

  it('makes a Note of its box, read back unchanged, bounded by its box, never turned', () => {
    const mark = Mark.note(note() as unknown as NoteInput)!;
    expect(mark).toEqual({ ...note(), kind: 'note', modifiedAt: note().createdAt });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([100, 600, 120, 620]);
    expect(Mark.turns(mark)).toBeNull();
  });

  it('keeps a glyph other than Comment, and holds Comment as none', () => {
    expect(Mark.note(note({ glyph: 'help' }) as unknown as NoteInput)?.glyph).toBe('help');
    expect(Mark.note(note({ glyph: 'comment' }) as unknown as NoteInput)).not.toHaveProperty(
      'glyph',
    );
  });

  it('refuses a glyph of no name it knows, and a box turned inside out', () => {
    expect(Mark.note(note({ glyph: 'skull' }) as unknown as NoteInput)).toBeNull();
    expect(Mark.note(note({ rect: [120, 600, 100, 620] }) as unknown as NoteInput)).toBeNull();
    expect(Mark.note(note({ rect: [100, 600, 120] }) as unknown as NoteInput)).toBeNull();
  });
});

describe('an Insert text', () => {
  const insert = (over: Record<string, unknown> = {}) => ({
    id: 'i1',
    page: 'p:4',
    rect: [98, 596, 102, 600],
    text: 'quarterly',
    colour: '#d1242f',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    ...over,
  });

  // marks.md "Making a mark": Insert text, its glyph's box and its text; moved, never resized or turned.
  it('makes an Insert text of its box and text, read back unchanged, bounded by its box, never turned', () => {
    const mark = Mark.insert(insert() as unknown as InsertInput)!;
    expect(mark).toEqual({ ...insert(), kind: 'insert', modifiedAt: insert().createdAt });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([98, 596, 102, 600]);
    expect(Mark.turns(mark)).toBeNull();
    expect(MARK_KIND_LABELS.insert).toBe('Insert text');
  });

  // marks.md "In the file": a file's Caret has no text.
  it('holds no text as empty, and cuts a text past the most a mark holds', () => {
    expect(Mark.insert(insert({ text: '' }) as unknown as InsertInput)?.text).toBe('');
    const long = 'w'.repeat(PDF_MARK_TEXT_MAX_CHARS + 5);
    expect(Mark.insert(insert({ text: long }) as unknown as InsertInput)?.text).toHaveLength(
      PDF_MARK_TEXT_MAX_CHARS,
    );
  });

  it('refuses a box turned inside out, a box of three numbers and a text that is no string', () => {
    expect(Mark.insert(insert({ rect: [102, 596, 98, 600] }) as unknown as InsertInput)).toBeNull();
    expect(Mark.insert(insert({ rect: [98, 596, 102] }) as unknown as InsertInput)).toBeNull();
    expect(Mark.insert(insert({ text: 7 }) as unknown as InsertInput)).toBeNull();
  });
});

describe('a Pinned file', () => {
  const KEY = 'c'.repeat(64);
  const pinned = (over: Record<string, unknown> = {}, file: Record<string, unknown> = {}) => ({
    id: 'f1',
    page: 'p:4',
    rect: [100, 600, 120, 620],
    colour: '#fdf1a9',
    opacity: 1,
    author: 'Ada',
    createdAt: 1_795_000_000_000,
    file: { key: KEY, name: 'terms.pdf', size: 1200, type: 'application/pdf', ...file },
    ...over,
  });
  const make = (over?: Record<string, unknown>, file?: Record<string, unknown>) =>
    Mark.pinned(pinned(over, file) as unknown as PinnedFileInput);

  // marks.md "Making a mark": A Pinned file holds its file's key, its name, size and type; moved, never turned.
  it('makes a Pinned file of its box and file, read back unchanged, bounded by its box, never turned', () => {
    const mark = make()!;
    expect(mark).toEqual({ ...pinned(), kind: 'pinned', modifiedAt: pinned().createdAt });
    expect(Mark.parse(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(Mark.bounds(mark)).toEqual([100, 600, 120, 620]);
    expect(Mark.turns(mark)).toBeNull();
    expect(MARK_KIND_LABELS.pinned).toBe('Pinned file');
  });

  // security.md "Embedded files": its name cleaned as an embedded file's; a type not written as one is none.
  it('cleans its name and its type', () => {
    expect(make({}, { name: 'in\u202Evoice/x.pdf', type: 'Not A Type' })?.file).toMatchObject({
      name: 'invoicex.pdf',
      type: '',
    });
  });

  it('refuses no key, a name of nothing, a size past the most a Pinned file holds, and a box inside out', () => {
    expect(make({}, { key: 'nope' })).toBeNull();
    expect(make({}, { name: ' / ' })).toBeNull();
    expect(make({}, { size: PDF_PINNED_FILE_MAX_BYTES + 1 })).toBeNull();
    expect(make({}, { size: 1.5 })).toBeNull();
    expect(make({ rect: [120, 600, 100, 620] })).toBeNull();
    expect(make({ file: null })).toBeNull();
  });
});
