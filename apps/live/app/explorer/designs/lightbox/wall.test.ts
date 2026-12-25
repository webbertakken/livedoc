import { describe, expect, it } from 'vitest';
import { WALL_STEPS, wallGrid, wallHeight } from './wall';

// docs/specs/013-workspace/explorer-designs.md "Lightbox": five steps, a contact sheet to two across.
describe('wallGrid', () => {
  it('goes from a contact sheet with no names to two across a desktop', () => {
    const steps = WALL_STEPS.map((_, step) => wallGrid(1392, step));
    expect(steps.map((g) => g.columns)).toEqual([12, 8, 5, 3, 2]);
    expect(steps.map((g) => g.captions)).toEqual([false, true, true, true, true]);
  });

  it('fills the room it has, one picture at least', () => {
    const grid = wallGrid(1392, 2);
    expect(grid.columns * grid.tile + (grid.columns - 1) * 16).toBeCloseTo(1392);
    expect(wallGrid(300, 4).columns).toBe(1);
  });

  it('makes room for larger text, and leaves the pictures as they are', () => {
    const normal = wallGrid(1392, 2);
    const larger = wallGrid(1392, 2, 2);
    expect(larger.picture).toBe(normal.picture);
    expect(larger.row - normal.row).toBe(normal.edge + normal.caption);
  });

  it('knows a run’s height before it is drawn', () => {
    const grid = wallGrid(1392, 2);
    expect(wallHeight(11, grid)).toBe(3 * grid.row);
    expect(wallHeight(0, grid)).toBe(0);
  });
});
