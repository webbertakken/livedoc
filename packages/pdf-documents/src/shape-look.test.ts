import { describe, expect, it } from 'vitest';
import { PDF_MARK_WIDTH_MAX_PT } from './limits';
import { ShapeLook } from './shape-look';

// objects.md "Shapes": Restyle, Read, A restyle.
describe('ShapeLook', () => {
  it('reads a restyle, leaving out what it does not hold', () => {
    expect(ShapeLook.parse({ kind: 'object', stroke: 'none', lineWidth: 2, moveX: 4 })).toEqual({
      stroke: 'none',
      lineWidth: 2,
    });
    expect(ShapeLook.parse({ kind: 'object' })).toEqual({});
    expect(ShapeLook.isNone({})).toBe(true);
    expect(ShapeLook.isNone({ opacity: 0.5 })).toBe(false);
  });

  it('refuses a restyle outside its limits', () => {
    expect(ShapeLook.parse({ stroke: 'red' })).toBeNull();
    expect(ShapeLook.parse({ fill: '#FF0000' })).toBeNull();
    expect(ShapeLook.parse({ lineWidth: PDF_MARK_WIDTH_MAX_PT + 1 })).toBeNull();
    expect(ShapeLook.parse({ lineStyle: 'wavy' })).toBeNull();
    expect(ShapeLook.parse({ opacity: 0 })).toBeNull();
  });

  it('reads dashes as the marks’ style they are at a width, solid for none', () => {
    expect(ShapeLook.styleOf([], 2)).toBe('solid');
    expect(ShapeLook.styleOf([6, 4], 2)).toBe('dashed');
    expect(ShapeLook.styleOf([5, 5], 2)).toBeUndefined();
  });

  it('writes and reads colours as #rrggbb', () => {
    expect(ShapeLook.hex(255, 8, 300)).toBe('#ff08ff');
    expect(ShapeLook.channels('#ff0800')).toEqual([255, 8, 0]);
  });

  it('lays a restyle over a look, none taking a colour away', () => {
    const look = { stroke: '#000000', fill: '#ff0000', lineWidth: 1, opacity: 1 };
    expect(ShapeLook.restyled(look, { stroke: 'none', fill: '#00ff00', opacity: 0.5 })).toEqual({
      fill: '#00ff00',
      lineWidth: 1,
      opacity: 0.5,
    });
    expect(ShapeLook.restyled(look, undefined)).toBe(look);
  });
});
