// @vitest-environment jsdom
// docs/specs/029-sheets/plan-links.md "The Spreadsheet slot" (D507): a sheet read-only, as a picture of its cells from
// A1, in a region that scrolls and takes focus.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applySheetWrite,
  cellKey,
  emptySheet,
  NOBODY,
  Workbook,
  type Sheet,
} from '@livedoc/sheets';
import { SpreadsheetSheetPicture } from './SpreadsheetSheetPicture';
import { sheetPicture, sheetPictureSvg } from './sheet-picture';

afterEach(cleanup);

function book(text: string): Workbook {
  let sheet: Sheet = emptySheet({
    id: 'sheetA',
    tabId: 'tabA',
    title: 'Costs',
    layout: { rows: ['r1', 'r2'], cols: ['c1', 'c2'] },
  });
  sheet = applySheetWrite(
    sheet,
    { kind: 'cells', cells: [{ r: 'r1', c: 'c1', i: { s: text } }] },
    { now: 0, by: NOBODY },
  ).sheet;
  return new Workbook({ sheets: [sheet], locale: 'en-GB' });
}

describe('a sheet’s picture', () => {
  it('draws its cells as an SVG document, none for a sheet it does not hold', () => {
    const svg = sheetPictureSvg(book('Rent'), 'sheetA', 'Costs')!;
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('Rent');
    expect(sheetPictureSvg(book('Rent'), 'nope', 'Costs')).toBeNull();
  });

  // review.md "Version history" (D553): a version's changed cells tinted and outlined in their writers' colours.
  it('draws each changed cell in its writer’s colour and answers where it is, in rows then columns', () => {
    const changes = new Map([
      [cellKey('r2', 'c1'), '#e11d48'],
      [cellKey('r1', 'c2'), '#2563eb'],
    ]);
    const drawn = sheetPicture(book('Rent'), 'sheetA', 'Costs', changes)!;
    expect(drawn.svg).toContain('#e11d48');
    expect(drawn.marks.map((m) => [m.key, m.colour])).toEqual([
      [cellKey('r1', 'c2'), '#2563eb'],
      [cellKey('r2', 'c1'), '#e11d48'],
    ]);
    expect(drawn.marks[0]).toMatchObject({ address: 'B1' });
    expect(drawn.marks[1]!.y).toBeGreaterThan(drawn.marks[0]!.y);
    expect(sheetPicture(book('Rent'), 'sheetA', 'Costs')!.marks).toEqual([]);
  });

  it('shows it as an image in a focusable region named for it', () => {
    render(
      <SpreadsheetSheetPicture
        wb={book('Rent <b>&')}
        sheetId="sheetA"
        title="Costs"
        label="Costs · Budget"
        version={1}
      />,
    );
    const region = screen.getByRole('region', { name: 'Costs · Budget' });
    expect(region.tabIndex).toBe(0);
    const img = screen.getByRole<HTMLImageElement>('img', { name: 'Costs · Budget' });
    expect(img.src.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    // The cell's text is escaped in the picture, never markup of its own.
    const svg = decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1));
    expect(svg).toContain('Rent &lt;b&gt;&amp;');
  });

  it('draws nothing for a sheet the workbook does not hold', () => {
    const { container } = render(
      <SpreadsheetSheetPicture wb={book('x')} sheetId="nope" title="C" label="C" version={1} />,
    );
    expect(container.innerHTML).toBe('');
  });
});
