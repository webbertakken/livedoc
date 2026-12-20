import { describe, expect, it } from 'vitest';
import { PageName, PDF_PASTE_OFFSET_PT, type BuiltField } from '@livedoc/pdf-documents';
import { fieldCopies, fieldGrid, fieldsAcrossPages, pastedFields } from './pdf-field-copies';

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

// building-fields.md "Arranging fields": The copies' grid.
describe('fieldGrid', () => {
  const grid = (
    across: number,
    down: number,
    more: Partial<Parameters<typeof fieldGrid>[1]> = {},
  ) =>
    fieldGrid([TEXT], {
      across,
      down,
      gapAcross: 6,
      gapDown: 4,
      page: BOX,
      taken: ['Text 1'],
      room: 100,
      now: 9,
      ...more,
    });

  it('fills the grid row by row, a step of the box and the gap each way, each copy named in turn', () => {
    const made = grid(2, 2);
    expect('copies' in made && made.copies.map(({ name, rect }) => [name, rect])).toEqual([
      ['Text 2', [222, 600, 366, 622]],
      ['Text 3', [72, 574, 216, 596]],
      ['Text 4', [222, 574, 366, 596]],
    ]);
  });

  it('copies every field selected into each cell', () => {
    const made = fieldGrid([TEXT, TICK], {
      across: 1,
      down: 2,
      gapAcross: 0,
      gapDown: 0,
      page: BOX,
      taken: [],
      room: 100,
      now: 9,
    });
    // The box around both: 600 to 622 up, so a cell is 22 high.
    expect('copies' in made && made.copies.map(({ rect }) => rect)).toEqual([
      [72, 578, 216, 600],
      [300, 578, 314, 592],
    ]);
  });

  it('makes none from one cell', () => {
    expect(grid(1, 1)).toEqual({ copies: [] });
  });

  it('refuses a grid leaving the page, or more copies than allowed or room is left for', () => {
    expect(grid(5, 1)).toEqual({ refused: 'off-page' });
    expect(grid(1, 30)).toEqual({ refused: 'off-page' });
    expect(grid(4, 1, { room: 2 })).toEqual({ refused: 'too-many' });
    expect(
      fieldGrid(Array(60).fill(TEXT), {
        across: 20,
        down: 1,
        gapAcross: 0,
        gapDown: 0,
        page: null,
        taken: [],
        room: 1e6,
        now: 9,
      }),
    ).toEqual({ refused: 'too-many' });
  });
});

// building-fields.md "Arranging fields": Across pages.
describe('fieldsAcrossPages', () => {
  const [P1, P2, P3] = [PAGE, PageName.ofObject(8), PageName.ofObject(12)];
  const pages = [
    { name: P1, box: BOX },
    { name: P2, box: BOX },
    { name: P3, box: null },
  ];
  const across = (
    sources: readonly BuiltField[],
    more: Partial<Parameters<typeof fieldsAcrossPages>[1]> = {},
  ) => fieldsAcrossPages(sources, { pages, joined: true, taken: [], room: 100, now: 9, ...more });

  it('copies each onto every page but its own, in its box, joined by its name', () => {
    expect(across([TEXT, TICK])).toEqual({
      copies: [
        { ...TEXT, page: P2, added: 9 },
        { ...TICK, page: P2, added: 9 },
        { ...TEXT, page: P3, added: 9 },
        { ...TICK, page: P3, added: 9 },
      ],
    });
  });

  it('names each its own, pages in turn, where not joined', () => {
    const made = across([TEXT], { joined: false, taken: ['Text 1'] });
    expect('copies' in made && made.copies.map(({ name, page }) => [name, page])).toEqual([
      ['Text 2', P2],
      ['Text 3', P3],
    ]);
  });

  it('names a picture, a button and a signature field their own even joined', () => {
    const picture: BuiltField = { ...TEXT, type: 'picture', name: 'Photo' };
    const made = across([picture, TEXT], { taken: ['Picture 1'] });
    expect('copies' in made && made.copies.map(({ name }) => name)).toEqual([
      'Picture 2',
      'Total',
      'Picture 3',
      'Total',
    ]);
  });

  it('holds the box around the copies on a smaller page as drawn', () => {
    const small = { name: P2, box: [0, 0, 200, 300] as const };
    const made = across([TEXT], { pages: [small] });
    // 144 wide at 72 to 216, up at 600 to 622: moved left 16 and down 322.
    expect('copies' in made && made.copies[0]?.rect).toEqual([56, 278, 200, 300]);
  });

  it('refuses pages that are only its own, and more copies than allowed or room is left for', () => {
    expect(across([TEXT], { pages: [{ name: P1, box: BOX }] })).toEqual({ refused: 'own-page' });
    expect(across([TEXT, TICK], { room: 3 })).toEqual({ refused: 'too-many' });
    const many = Array.from({ length: 1001 }, (_, at) => ({
      name: PageName.ofObject(at + 100),
      box: null,
    }));
    expect(across([TEXT], { pages: many, room: 1e6 })).toEqual({ refused: 'too-many' });
  });
});

// building-fields.md "Arranging fields": Copy and paste.
describe('pastedFields', () => {
  const HERE = PageName.ofObject(20);
  const ELSEWHERE = PageName.ofObject(99);

  it('puts each on the page, its own field named past every name taken, made now', () => {
    expect(
      pastedFields([TEXT, TICK], { page: HERE, pages: [HERE], taken: ['Total', 'Text 1'], now: 9 }),
    ).toEqual([
      { ...TEXT, name: 'Text 2', page: HERE, added: 9 },
      { ...TICK, name: 'Tick box 1', page: HERE, added: 9 },
    ]);
  });

  it('sends a button going to a page this document lacks to its first page', () => {
    const button: BuiltField = {
      ...TEXT,
      type: 'button',
      action: { page: ELSEWHERE },
    };
    const reset: BuiltField = { ...TEXT, type: 'button', action: 'reset' };
    const pages = [PAGE, HERE];
    const [gone, kept, still] = pastedFields(
      [button, { ...button, action: { page: HERE } }, reset],
      { page: HERE, pages, taken: [], now: 9 },
    );
    expect(gone).toMatchObject({ action: { page: PAGE } });
    expect(kept).toMatchObject({ action: { page: HERE } });
    expect(still).toMatchObject({ action: 'reset' });
  });
});
