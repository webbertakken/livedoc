// building-fields.md "Properties": Look; the border styles drawn as Acrobat draws them in a field's own appearance:
// dashed 3 on 3 off, underline the bottom side alone, bevelled and inset a band inside as wide as the border, words
// kept clear of it.
import { describe, expect, it } from 'vitest';
import { BUILT_FIELD_LOOK, type BuiltFieldLook } from '../built-field-look';
import { borderLines, borderPadding } from './built-field-border';

const look = (over: Partial<BuiltFieldLook>): BuiltFieldLook => ({ ...BUILT_FIELD_LOOK, ...over });

describe('a built field’s border in its own appearance', () => {
  it('draws none with no border, solid and dashed as a box, underline as the bottom side', () => {
    expect(borderLines(look({ border: 'none' }), 100, 20)).toEqual([]);
    expect(borderLines(look({}), 100, 20)).toEqual(['q 0.6 0.6 0.6 RG 1 w 0.5 0.5 99 19 re S Q']);
    expect(borderLines(look({ borderStyle: 'dashed', lineWidth: 2 }), 100, 20)).toEqual([
      'q 0.6 0.6 0.6 RG 2 w [3] 0 d 1 1 98 18 re S Q',
    ]);
    expect(borderLines(look({ borderStyle: 'underline' }), 100, 20)).toEqual([
      'q 0.6 0.6 0.6 RG 1 w 0 0.5 m 100 0.5 l S Q',
    ]);
  });

  it('bands a bevelled border white and the fill at half, grey with no fill; an inset one in greys', () => {
    const [, filled] = borderLines(look({ borderStyle: 'bevelled', fill: '#ffff00' }), 100, 20);
    expect(filled).toMatch(/^q 1 1 1 rg 1 1 m .* h f 0\.5 0\.5 0 rg .* h f Q$/);
    const [, bare] = borderLines(look({ borderStyle: 'bevelled' }), 100, 20);
    expect(bare).toContain('h f 0.5 0.5 0.5 rg');
    const [, inset] = borderLines(look({ borderStyle: 'inset' }), 100, 20);
    expect(inset).toMatch(/^q 0\.5 0\.5 0\.5 rg .* h f 0\.75 0\.75 0\.75 rg /);
  });

  it('keeps words past the border, and past a band', () => {
    expect(borderPadding(look({ border: 'none', lineWidth: 3 }))).toBe(1);
    expect(borderPadding(look({ lineWidth: 3 }))).toBe(3);
    expect(borderPadding(look({ lineWidth: 3, borderStyle: 'inset' }))).toBe(6);
  });
});
