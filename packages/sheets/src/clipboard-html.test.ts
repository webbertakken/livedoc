import { fuzzMarkup } from '@livedoc/icons/markup-fuzz';
import { describe, expect, it } from 'vitest';
import type { SheetClip } from './clipboard';
import { clipToHtml } from './clipboard-html';

// The HTML form of a copied range (docs/specs/029-sheets/grid-and-editing.md "Clipboard").
const CLIP: SheetClip = {
  v: 1,
  rows: 1,
  cols: 2,
  cells: [
    [
      {
        i: { s: 'Rent' },
        format: {
          b: true,
          fc: '#111111',
          bg: '#ffffff',
          ha: 'c',
          va: 'm',
          ff: 'inter',
          fs: 12,
          bt: { w: 1, s: 'solid', c: '#000000' },
        },
      },
      null,
    ],
  ] as unknown as SheetClip['cells'],
  values: [['Rent', '']],
  from: { sheetId: 's', r: 0, c: 0, range: 'A1:B1' },
  merges: [{ i1: 0, j1: 0, i2: 0, j2: 1 }],
  formulas: { '0,0': '=B1&"x"' },
};

describe('clipToHtml', () => {
  it('writes a cell with its formats, its span and its formula', () => {
    const html = clipToHtml(CLIP);

    expect(html).toContain('colspan="2"');
    expect(html).toContain('font-size:12pt');
    expect(html).toContain('border-top:1px solid #000000');
    expect(html).toContain('data-sheets-formula="=R[0]C[1]&amp;&quot;x&quot;"');
  });

  it('writes no field of the copy as it is', () => {
    const { raw, renders } = fuzzMarkup(CLIP, (clip) => clipToHtml(clip));

    expect(raw).toEqual([]);
    expect(renders).toBeGreaterThan(50);
  });
});
