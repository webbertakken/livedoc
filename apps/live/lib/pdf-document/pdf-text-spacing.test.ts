import { describe, expect, it } from 'vitest';
import type { BoxRun } from '@livedoc/pdf-documents';
import {
  SPACING_FIELDS,
  spacingRange,
  spacingShown,
  spacingText,
  spacingTyped,
  type SpacingField,
} from './pdf-text-spacing';

// editing-text.md "The Spacing panel": the box's line and paragraph spacing, its characters' spacing and scale, read
// as nothing where the characters mix two; a typed value brought into its range, an emptied field its own.

const spec = (field: SpacingField) => SPACING_FIELDS.find((each) => each.field === field)!;

function commonOf(runs: readonly BoxRun[]) {
  return <T>(of: (run: BoxRun) => T): T | null => {
    const values = runs.map(of);
    return values.length > 0 && values.every((value) => value === values[0]) ? values[0]! : null;
  };
}

describe('spacingShown', () => {
  it('reads the box’s own and the characters’ own where nothing is set', () => {
    expect(spacingShown(undefined, commonOf([{ text: 'a', look: 0 }]))).toEqual({
      lineSpacing: null,
      before: 0,
      after: 0,
      spacing: 0,
      scale: 100,
    });
  });

  it('reads what is set, and nothing for characters that mix two', () => {
    const runs: BoxRun[] = [
      { text: 'a', look: 0, format: { spacing: 40, scale: 80 } },
      { text: 'b', look: 0, format: { scale: 80 } },
    ];
    expect(spacingShown({ lineSpacing: 1.5, before: 6, after: 12 }, commonOf(runs))).toEqual({
      lineSpacing: 1.5,
      before: 6,
      after: 12,
      spacing: null,
      scale: 80,
    });
  });
});

describe('spacingText', () => {
  it('writes at most two decimals, and nothing for null', () => {
    expect(spacingText(1.15)).toBe('1.15');
    expect(spacingText(1.5)).toBe('1.5');
    expect(spacingText(2 / 3)).toBe('0.67');
    expect(spacingText(null)).toBe('');
  });
});

describe('spacingTyped', () => {
  it('reads a number, a decimal comma as a point, to two decimals', () => {
    expect(spacingTyped(spec('lineSpacing'), ' 1,25 ')).toBe(1.25);
    expect(spacingTyped(spec('before'), '6.333')).toBe(6.33);
  });

  it('brings a number into the field’s range', () => {
    expect(spacingTyped(spec('scale'), '900')).toBe(400);
    expect(spacingTyped(spec('scale'), '1')).toBe(25);
    expect(spacingTyped(spec('spacing'), '-500')).toBe(-200);
    expect(spacingTyped(spec('after'), '-3')).toBe(0);
    expect(spacingTyped(spec('lineSpacing'), '9')).toBe(4);
  });

  it('gives the field’s own for an emptied field, and nothing for no number', () => {
    expect(spacingTyped(spec('lineSpacing'), '')).toBeNull();
    expect(spacingTyped(spec('scale'), '  ')).toBe(100);
    expect(spacingTyped(spec('before'), 'wide')).toBeUndefined();
  });
});

describe('spacingRange', () => {
  it('says a field’s unit and range in words', () => {
    expect(spacingRange(spec('before'))).toBe('points, 0 to 400');
    expect(spacingRange(spec('spacing'))).toBe('thousandths of an em, -200 to 1,000');
  });
});
