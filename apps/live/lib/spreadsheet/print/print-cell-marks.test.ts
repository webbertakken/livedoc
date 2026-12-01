// docs/specs/029-sheets/files-and-print.md "Print": a printed cell's sparkline, dropdown chip or arrow, and picture,
// drawn as the sheet's image draws them.
import { describe, expect, it } from 'vitest';
import { planPalette, type SheetRenderModel } from '@livedoc/document';
import { SPARK_ACCENT } from '@livedoc/sheets';
import { cellMarks, type PageMapping } from './print-cell-marks';

type Cell = SheetRenderModel['cells'][number];

// Sheet px straight through, offset so a slip shows.
const at: PageMapping = { X: (px) => px + 100, Y: (px) => px + 200, pt: (px) => px };
const box = { x: 10, y: 20, w: 120, h: 28 };
const cell = (more: Partial<Cell>): Cell => ({
  r: 0,
  c: 0,
  text: '',
  align: 'l',
  valign: 'b',
  ...more,
});

describe('cellMarks', () => {
  it('draws a sparkline line as a path in the accent, and its columns as boxes', () => {
    const { items, text, picture } = cellMarks(
      cell({
        spark: [
          { k: 'path', d: 'M2 22L52 2', paint: SPARK_ACCENT, width: 1.5 },
          { k: 'rect', x: 4, y: 5, w: 6, h: 7, paint: 'red', opacity: 0.5 },
        ],
      }),
      box,
      at,
      '#000000',
    );
    expect(items).toEqual([
      {
        kind: 'path',
        points: [
          [112, 242],
          [162, 222],
        ],
        width: 1.5,
        colour: planPalette('light').focus,
      },
      { kind: 'box', x: 114, y: 225, width: 6, height: 7, colour: '#ff0000', opacity: 0.5 },
    ]);
    expect(text).toBeNull();
    expect(picture).toBeNull();
  });

  it('draws a chip as a pill with its chevron, its text starting inside it in its own ink', () => {
    const { items, text } = cellMarks(
      cell({ text: 'Done', chip: { color: '#1e3a8a' } }),
      box,
      at,
      '#000000',
    );
    const pill = items[0]!;
    const chevron = items[1];
    expect(pill).toMatchObject({ kind: 'box', colour: '#1e3a8a', x: 116 });
    if (pill.kind !== 'box') throw new Error('no pill');
    expect(pill.radius).toBeCloseTo(pill.height / 2);
    expect(chevron).toMatchObject({ kind: 'path', colour: '#ffffff' });
    expect(text).toMatchObject({ kind: 'chip', x: 24, colour: '#ffffff' });
  });

  it('keeps room for a dropdown arrow, and leaves a chip without text undrawn', () => {
    const arrow = cellMarks(cell({ text: 'x', arrow: true }), box, at, '#000000');
    expect(arrow.items).toHaveLength(1);
    expect(arrow.text).toEqual({ kind: 'arrow', rightInset: 16 });
    expect(cellMarks(cell({ chip: {} }), box, at, '#000000').items).toEqual([]);
  });

  it('holds a picture in proportion in its cell, the gridline left showing', () => {
    const { picture } = cellMarks(cell({ picture: { id: 'gallery-2' } }), box, at, '#000000');
    expect(picture).toEqual({
      id: 'cell-picture-0-0',
      draw: { kind: 'image', imageId: 'gallery-2', fit: 'contain' },
      box: { x: 110, y: 220, width: 119, height: 27 },
      clip: { x: 110, y: 220, width: 119, height: 27 },
    });
  });
});
