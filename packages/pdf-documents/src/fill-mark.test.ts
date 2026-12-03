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
