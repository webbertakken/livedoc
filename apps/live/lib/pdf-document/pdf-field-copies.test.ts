import { describe, expect, it } from 'vitest';
import { PageName, PDF_PASTE_OFFSET_PT, type BuiltField } from '@livedoc/pdf-documents';
import { fieldCopies } from './pdf-field-copies';

// building-fields.md "Arranging fields": Duplicate.
const PAGE = PageName.ofObject(4);
const BOX = [0, 0, 612, 792] as const;
const TEXT: BuiltField = {
  type: 'text',
  name: 'Total',
  page: PAGE,
  rect: [72, 600, 216, 622],
  added: 1,
  tooltip: 'The total',
  locked: true,
};
const TICK: BuiltField = {
  type: 'tick-box',
  name: 'Tick box 2',
  page: PAGE,
  rect: [300, 600, 314, 614],
  added: 2,
  option: 'Yes',
};

describe('fieldCopies', () => {
  it('copies each a step right and down, named past every name taken, its other properties kept', () => {
    const copies = fieldCopies([TEXT, TICK], {
      page: BOX,
      taken: ['Text 4', 'Tick box 2'],
      now: 9,
    });
    const step = PDF_PASTE_OFFSET_PT;
    expect(copies).toEqual([
      { ...TEXT, name: 'Text 5', rect: [72 + step, 600 - step, 216 + step, 622 - step], added: 9 },
      {
        ...TICK,
        name: 'Tick box 3',
        rect: [300 + step, 600 - step, 314 + step, 614 - step],
        added: 9,
      },
    ]);
  });

  it('names copies of one word in turn', () => {
    const copies = fieldCopies([TEXT, { ...TEXT, name: 'Other' }], {
      page: BOX,
      taken: [],
      now: 9,
    });
    expect(copies.map(({ name }) => name)).toEqual(['Text 1', 'Text 2']);
  });

  it('moves what is copied only as far as keeps the box around it on the page', () => {
    const corner: BuiltField = { ...TEXT, rect: [600, 5, 610, 20] };
    expect(fieldCopies([corner], { page: BOX, taken: [], now: 9 })[0]?.rect).toEqual([
      602, 0, 612, 15,
    ]);
    // Unread page: not held.
    expect(fieldCopies([corner], { page: null, taken: [], now: 9 })[0]?.rect).toEqual([
      610, -5, 620, 10,
    ]);
  });

  it('copies nothing from nothing', () => {
    expect(fieldCopies([], { page: BOX, taken: [], now: 9 })).toEqual([]);
  });
});
