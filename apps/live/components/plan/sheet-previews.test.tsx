// @vitest-environment jsdom
// docs/specs/029-sheets/sheet.md "Sheet templates": every Spreadsheets choice has a picture; a template's draws its
// header in its accent, and the chart it places.
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { accentHead, SHEET_TEMPLATES } from '@livedoc/sheets';
import { planPalette } from './plan-palette';
import { SHEET_TILES, SheetPreview, sheetTile } from './sheet-previews';

const palette = planPalette('light');

describe('the Spreadsheets pictures', () => {
  it('lists the empty sheet, then every template', () => {
    expect(SHEET_TILES.map((t) => t.start)).toEqual([null, ...SHEET_TEMPLATES.map((t) => t.id)]);
  });

  it('finds a start’s tile, else the empty sheet’s', () => {
    expect(sheetTile('tracker').start).toBe('tracker');
    expect(sheetTile(null)).toBe(SHEET_TILES[0]);
    expect(sheetTile('cards')).toBe(SHEET_TILES[0]);
  });

  it.each(SHEET_TEMPLATES)('draws $name in its accent, with its chart when it has one', (t) => {
    const tile = SHEET_TILES.find((x) => x.start === t.id)!;
    const { container } = render(<SheetPreview palette={palette} tile={tile} />);
    const fills = [...container.querySelectorAll('rect')].map((r) => r.getAttribute('fill'));
    expect(fills).toContain(accentHead(t.accent));
    const chartMark =
      t.chart === 'pie-chart' ? 'path' : t.chart === 'line-chart' ? 'polyline' : null;
    if (chartMark) expect(container.querySelector(chartMark)).toBeTruthy();
  });

  it('draws the empty sheet’s picked cell', () => {
    const empty = render(<SheetPreview palette={palette} tile={SHEET_TILES[0]!} />);
    expect(empty.container.querySelectorAll('rect').length).toBe(2);
  });
});
