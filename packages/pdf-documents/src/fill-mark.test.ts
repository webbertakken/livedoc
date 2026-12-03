import { describe, expect, it } from 'vitest';
import { FillMark } from './fill-mark';
import { PageName } from './page-name';
import { PageRules } from './page-rules';

// fields.md "Placing a fill mark": the box a press lands in, and each fill mark sized to it or centred on the press,
// as the mark of its kind with its name as its subject.

const page = PageName.ofObject(1);
const by = { id: 'fill-1', page, author: 'Ada', authorKey: 'adder-key-of-ada', createdAt: 1_000 };
const rules: PageRules = {
  lines: [[72, 500, 272, 500]],
  boxes: [
    [72, 600, 172, 700],
    [300, 600, 320, 620],
    [305, 605, 315, 615],
    [0, 0, 612, 792],
  ],
  cut: false,
};

describe('the box a press lands in', () => {
  it('is the smallest box holding the press whose sides are within the most', () => {
    expect(FillMark.boxAt(rules, { x: 310, y: 610 })).toEqual([305, 605, 315, 615]);
    expect(FillMark.boxAt(rules, { x: 302, y: 602 })).toEqual([300, 600, 320, 620]);
  });

  it('is none where only a box too large holds it, or none does', () => {
    expect(FillMark.boxAt(rules, { x: 100, y: 650 })).toBeNull();
    expect(FillMark.boxAt(PageRules.none(), { x: 100, y: 650 })).toBeNull();
  });
});

describe('a fill mark placed', () => {
  it('makes a Tick a Drawing of one stroke filling the square inset in its box, named Tick', () => {
    const mark = FillMark.place('tick', { x: 310, y: 610 }, [300, 600, 320, 620], by)!;
    expect(mark).toMatchObject({ kind: 'drawing', subject: 'Tick', colour: '#000000', opacity: 1 });
    if (mark.kind !== 'drawing') throw new Error('not a drawing');
    expect(mark.strokes).toHaveLength(1);
    expect(mark.strokes[0]).toHaveLength(6);
    // A side of 20 less 15% at each side: 14 across, from 303 to 317, its line an eighth of it.
    expect(mark.strokes[0]![0]).toBeCloseTo(303);
    expect(mark.strokes[0]![4]).toBeCloseTo(317);
    expect(mark.width).toBeCloseTo(1.75);
  });

  it('makes a Cross two strokes corner to corner, centred on the press in no box', () => {
    const mark = FillMark.place('cross', { x: 100, y: 100 }, null, by)!;
    expect(mark).toMatchObject({
      kind: 'drawing',
      subject: 'Cross',
      strokes: [
        [95, 95, 105, 105],
        [95, 105, 105, 95],
      ],
    });
  });

  it('holds a Tick’s line between the least and the most a fill mark’s line may be', () => {
    const wide = FillMark.place('tick', { x: 36, y: 36 }, [0, 0, 72, 72], by)!;
    expect(wide).toMatchObject({ width: 3 });
  });

  it('makes a Dot an Ellipse filled in its own colour, half the square across', () => {
    expect(FillMark.place('dot', { x: 310, y: 610 }, [300, 600, 320, 620], by)).toMatchObject({
      kind: 'ellipse',
      subject: 'Dot',
      fill: '#000000',
      rect: [306.5, 606.5, 313.5, 613.5],
      width: 1.5,
    });
  });

  it('makes a Circle an Ellipse around its box, or wide and half as tall on the press', () => {
    expect(FillMark.place('circle', { x: 310, y: 610 }, [300, 600, 320, 620], by)).toMatchObject({
      kind: 'ellipse',
      subject: 'Circle',
      rect: [297, 597, 323, 623],
    });
    const free = FillMark.place('circle', { x: 100, y: 100 }, null, by)!;
    expect(free).toMatchObject({ rect: [82, 91, 118, 109] });
    expect('fill' in free).toBe(false);
  });

  it('makes a Line a Line across its box through its middle, or level on the press, with no subject', () => {
    expect(FillMark.place('line', { x: 302, y: 602 }, [300, 600, 320, 620], by)).toMatchObject({
      kind: 'line',
      line: [300, 610, 320, 610],
      width: 1.5,
    });
    const free = FillMark.place('line', { x: 100, y: 100 }, null, by)!;
    expect(free).toMatchObject({ line: [82, 100, 118, 100] });
    expect(free.subject).toBeUndefined();
  });

  it('keeps who placed it', () => {
    expect(FillMark.place('dot', { x: 1, y: 1 }, null, by)).toMatchObject({
      id: 'fill-1',
      author: 'Ada',
      authorKey: 'adder-key-of-ada',
      createdAt: 1_000,
      modifiedAt: 1_000,
    });
  });
});

describe('a fill Text opened by a press', () => {
  const PAGE = [0, 0, 612, 792] as const;
  const serif = { size: 14, face: 'serif' as const };
  const form: PageRules = {
    lines: [
      [72, 500, 272, 500],
      [300, 300, 300, 400],
    ],
    boxes: [
      [300, 600, 500, 620],
      [72, 600, 172, 700],
    ],
    cut: false,
  };

  it('sets one line across the box it lands in, centred in its height, in the nearest text’s face', () => {
    const opened = FillMark.textAt(form, serif, { x: 350, y: 610 }, PAGE);
    expect(opened).toMatchObject({
      at: 'box',
      left: 300,
      width: 200,
      narrows: false,
      font: 'Roboto Serif',
    });
    // A 20-point box holds 14 points less its padding: (20 - 4) / 1.2.
    expect(opened.size).toBeCloseTo(13.33, 1);
    expect(opened.top - opened.height / 2).toBeCloseTo(610);
  });

  it('keeps the size where the box is high enough, and passes over a box higher than the most', () => {
    const tall: PageRules = { lines: [], boxes: [[300, 600, 500, 640]], cut: false };
    expect(FillMark.textAt(tall, serif, { x: 350, y: 610 }, PAGE).size).toBe(14);
    expect(FillMark.textAt(form, serif, { x: 100, y: 650 }, PAGE).at).toBe('press');
  });

  it('sits on the line under the press, from the press to its end, narrowed to its words', () => {
    const opened = FillMark.textAt(form, { size: 9, face: 'mono' }, { x: 100, y: 510 }, PAGE);
    expect(opened).toMatchObject({
      at: 'line',
      left: 100,
      // A Text's first width, past the line's end at 272: words run on rather than wrap across the line.
      width: 216,
      narrows: true,
      size: 9,
      font: 'Roboto Mono',
    });
    expect(opened.top - opened.height).toBeCloseTo(500);
    // A long line gives its whole length to its end, held to the page.
    const long: PageRules = { lines: [[72, 500, 600, 500]], boxes: [], cut: false };
    expect(FillMark.textAt(long, serif, { x: 100, y: 510 }, PAGE).width).toBe(500);
    expect(FillMark.textAt(long, serif, { x: 500, y: 510 }, PAGE).width).toBe(112);
    // A press a little under the line still takes it.
    expect(FillMark.textAt(form, serif, { x: 100, y: 497 }, PAGE).at).toBe('line');
  });

  it('opens at the press where no line lies near under it, or the line ends before it', () => {
    expect(FillMark.textAt(form, serif, { x: 100, y: 540 }, PAGE)).toMatchObject({
      at: 'press',
      left: 100,
      top: 540,
      narrows: true,
    });
    expect(FillMark.textAt(form, serif, { x: 280, y: 510 }, PAGE).at).toBe('press');
  });

  it('sets Helvetica at the size for a page of no text, and none in a sans face', () => {
    const opened = FillMark.textAt(PageRules.none(), null, { x: 10, y: 10 }, PAGE);
    expect(opened).toMatchObject({ at: 'press', size: 12 });
    expect(opened.font).toBeUndefined();
    expect(
      FillMark.textAt(form, { size: 10, face: 'sans' }, { x: 1, y: 1 }, PAGE).font,
    ).toBeUndefined();
  });
});
