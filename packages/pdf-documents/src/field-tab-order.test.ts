import { describe, expect, it } from 'vitest';
import { FieldTabOrder } from './field-tab-order';

// A place by its name and its box: left, bottom, right, top.
const at = (name: string, left: number, top: number) => ({
  name,
  rect: [left, top - 20, left + 100, top] as const,
});
const names = (places: readonly { name: string }[]) => places.map((place) => place.name);

describe('FieldTabOrder.of', () => {
  // fields.md "Filling": a page says its order by its Tabs; structure is taken as declared, none keeps declared.
  it('reads a page’s Tabs as rows, columns or the declared order', () => {
    expect(FieldTabOrder.of('R')).toBe('rows');
    expect(FieldTabOrder.of('C')).toBe('columns');
    expect(FieldTabOrder.of('S')).toBe('declared');
    expect(FieldTabOrder.of(null)).toBe('declared');
    expect(FieldTabOrder.of('W')).toBe('declared');
  });
});

describe('FieldTabOrder.sort', () => {
  const page = [at('c', 300, 500), at('a', 50, 700), at('d', 50, 500), at('b', 300, 701)];

  it('keeps the declared order as the page lists its annotations', () => {
    expect(names(FieldTabOrder.sort(page, 'declared'))).toEqual(['c', 'a', 'd', 'b']);
  });

  // "Row order reads top to bottom, then left to right; tops within PDF_FIELD_ROW_SLACK_PT are one row".
  it('reads rows top to bottom, then left to right, tops within the slack one row', () => {
    expect(names(FieldTabOrder.sort(page, 'rows'))).toEqual(['a', 'b', 'd', 'c']);
  });

  it('starts a new row past the slack', () => {
    const steps = [at('right', 300, 700), at('left', 50, 690)];
    expect(names(FieldTabOrder.sort(steps, 'rows'))).toEqual(['right', 'left']);
  });

  it('reads columns left to right, then top to bottom, lefts within the slack one column', () => {
    const columns = [at('low', 51, 300), at('right', 300, 900), at('high', 50, 700)];
    expect(names(FieldTabOrder.sort(columns, 'columns'))).toEqual(['high', 'low', 'right']);
  });

  it('keeps places alike in their declared order, and never changes what it is given', () => {
    const twins = [at('first', 50, 700), at('second', 50, 700)];
    expect(names(FieldTabOrder.sort(twins, 'rows'))).toEqual(['first', 'second']);
    expect(names(FieldTabOrder.sort(twins, 'columns'))).toEqual(['first', 'second']);
    expect(names(page)).toEqual(['c', 'a', 'd', 'b']);
  });
});
