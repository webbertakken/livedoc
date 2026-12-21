import { describe, expect, it } from 'vitest';
import { ObjectOrder, type OrderedObject } from './object-order';

// objects.md "Arranging": A rank, The steps.

/** A page of ten objects: a shape at 2, a picture at 5, a shape at 8, and one picture added, at 10. */
const COUNT = 10;
const PAGE: OrderedObject<string>[] = [
  { name: 'o:2', own: 2 },
  { name: 'o:5', own: 5 },
  { name: 'o:8', own: 8 },
  { name: 'n:a', own: ObjectOrder.addedRank(COUNT, 0) },
];

const step = (
  objects: OrderedObject<string>[],
  name: string,
  way: Parameters<typeof ObjectOrder.steps>[2],
) => ObjectOrder.steps(objects, [name], way, COUNT)?.get(name) ?? null;

describe('ObjectOrder', () => {
  it('reads an order as any finite number, and none as its own rank', () => {
    expect(ObjectOrder.parse(undefined)).toBeUndefined();
    expect(ObjectOrder.parse(-3.25)).toBe(-3.25);
    expect(ObjectOrder.parse(Number.NaN)).toBeNull();
    expect(ObjectOrder.parse(Number.POSITIVE_INFINITY)).toBeNull();
    expect(ObjectOrder.parse('1')).toBeNull();
  });

  it('ranks an edited text box half a step below the count, and the added from the count on', () => {
    expect(ObjectOrder.textRank(COUNT)).toBe(9.5);
    expect(ObjectOrder.addedRank(COUNT, 2)).toBe(12);
  });

  it('sorts lowest first, equal ranks as they stand without orders', () => {
    const sorted = ObjectOrder.sorted([
      { name: 'o:8', own: 8, order: 2 },
      { name: 'o:2', own: 2 },
      { name: 'o:5', own: 5, order: -1 },
    ]);
    expect(sorted.map(({ name }) => name)).toEqual(['o:5', 'o:2', 'o:8']);
  });

  it('brings to front one above every object of the page, dimmed once on top of all', () => {
    expect(step(PAGE, 'o:2', 'front')).toBe(11);
    // On top of the pictures and shapes, yet below the file's own content beyond them.
    expect(step(PAGE.slice(0, 3), 'o:8', 'front')).toBe(10);
    expect(step(PAGE, 'n:a', 'front')).toBeNull();
  });

  it('sends to back one below every object of the page, dimmed once beneath all', () => {
    expect(step(PAGE, 'n:a', 'back')).toBe(-1);
    // Lowest of the pictures and shapes, yet above the file's own content before it.
    expect(step(PAGE, 'o:2', 'back')).toBe(-1);
    const sent = PAGE.map((object) => (object.name === 'o:2' ? { ...object, order: -1 } : object));
    expect(step(sent, 'o:2', 'back')).toBeNull();
  });

  it('brings forward just above the next, halfway to the next whole rank', () => {
    expect(step(PAGE, 'o:2', 'forward')).toBe(5.5);
    expect(step(PAGE, 'o:8', 'forward')).toBe(10.5);
    expect(step(PAGE, 'n:a', 'forward')).toBeNull();
  });

  it('brings forward halfway to the one above the next where it is nearer than a whole rank', () => {
    const near = PAGE.map((object) => (object.name === 'o:8' ? { ...object, order: 5.5 } : object));
    expect(step(near, 'o:2', 'forward')).toBe(5.25);
  });

  it('sends backward just below the one beneath, halfway to the next whole rank or the one below that', () => {
    expect(step(PAGE, 'o:8', 'backward')).toBe(4.5);
    expect(step(PAGE, 'o:5', 'backward')).toBe(1.5);
    expect(step(PAGE, 'o:2', 'backward')).toBeNull();
    const near = PAGE.map((object) => (object.name === 'o:2' ? { ...object, order: 4.5 } : object));
    expect(step(near, 'o:8', 'backward')).toBe(4.75);
  });

  it('steps past an equal rank to the next whole one', () => {
    const tied = PAGE.map((object) => (object.name === 'n:a' ? { ...object, order: 8 } : object));
    expect(step(tied, 'o:5', 'forward')).toBe(8.5);
  });

  it('moves several as one, their own order kept', () => {
    const steps = (names: string[], way: Parameters<typeof ObjectOrder.steps>[2]) =>
      ObjectOrder.steps(PAGE, names, way, COUNT);
    expect(steps(['n:a', 'o:2'], 'front')).toEqual(
      new Map([
        ['o:2', 11],
        ['n:a', 12],
      ]),
    );
    const onTop = PAGE.map((object) =>
      object.name === 'o:8' ? { ...object, order: 10.5 } : object,
    );
    expect(ObjectOrder.steps(onTop, ['o:8', 'n:a'], 'front', COUNT)).toBeNull();
    expect(steps(['o:5', 'n:a'], 'back')).toEqual(
      new Map([
        ['o:5', -2],
        ['n:a', -1],
      ]),
    );
    // Above the shape at 8, evenly below 9.
    expect(steps(['o:2', 'o:5'], 'forward')).toEqual(
      new Map([
        ['o:2', 8 + 1 / 3],
        ['o:5', 8 + 2 / 3],
      ]),
    );
    expect(steps(['o:8', 'n:a'], 'backward')).toEqual(
      new Map([
        ['o:8', 4 + 1 / 3],
        ['n:a', 4 + 2 / 3],
      ]),
    );
    expect(steps(['o:2', 'o:5'], 'backward')).toBeNull();
  });

  it('gives nothing for an object not among them', () => {
    expect(step(PAGE, 'o:9', 'front')).toBeNull();
  });
});
