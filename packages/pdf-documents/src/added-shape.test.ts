import { describe, expect, it } from 'vitest';
import { AddedShape } from './added-shape';
import { PDF_SHAPE_MAX_POINTS } from './limits';

// objects.md "Shapes": Add, An added shape.
const LOOK = { stroke: '#0000ff', lineWidth: 2, opacity: 1 };

describe('AddedShape', () => {
  it('makes a rectangle’s entry of its four corners, closed, in its look', () => {
    const entry = AddedShape.of(
      'rectangle',
      { kind: 'rectangle', rect: [100, 200, 200, 250], width: 2 },
      LOOK,
    );
    expect(entry).toMatchObject({ kind: 'shape', shape: 'rectangle', closed: true, ...LOOK });
    expect(entry!.points).toHaveLength(8);
    expect(AddedShape.parse(entry)).toMatchObject({
      shape: 'rectangle',
      box: [100, 200, 200, 250],
      place: {},
      look: LOOK,
    });
  });

  it('makes a line’s entry open, and an ellipse’s within the most corners', () => {
    const line = AddedShape.of('line', { kind: 'line', line: [10, 10, 90, 40], width: 2 }, LOOK)!;
    expect(line).toMatchObject({ closed: false, points: [10, 10, 90, 40] });
    const ellipse = AddedShape.of(
      'ellipse',
      { kind: 'ellipse', rect: [0, 0, 300, 100], width: 2 },
      LOOK,
    )!;
    expect(ellipse.points.length / 2).toBeLessThanOrEqual(PDF_SHAPE_MAX_POINTS);
    expect(ellipse.points.length / 2).toBeGreaterThan(8);
  });

  it('refuses an entry malformed or past its limits', () => {
    const good = { kind: 'shape', shape: 'polygon', points: [0, 0, 10, 0, 5, 9], closed: true };
    expect(AddedShape.parse(good)).not.toBeNull();
    expect(AddedShape.parse({ ...good, kind: 'picture' })).toBeNull();
    expect(AddedShape.parse({ ...good, shape: 'cloud' })).toBeNull();
    expect(AddedShape.parse({ ...good, points: [0, 0, 10] })).toBeNull();
    expect(AddedShape.parse({ ...good, points: [0, 0, 1e9, 0] })).toBeNull();
    expect(AddedShape.parse({ ...good, closed: 'yes' })).toBeNull();
    expect(AddedShape.parse({ ...good, opacity: 2 })).toBeNull();
    expect(AddedShape.parse({ ...good, moveX: 1e9 })).toBeNull();
  });
});
