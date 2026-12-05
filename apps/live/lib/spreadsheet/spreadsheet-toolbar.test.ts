import { describe, expect, it } from 'vitest';
import { catalogueItems } from '@/lib/office/office-catalogue';
import { visibleToolbar } from '@/lib/office/office-toolbar';
import { spreadsheetMenus } from './spreadsheet-menus';
import { SPREADSHEET_SHORTCUTS } from './spreadsheet-shortcuts';
import { SPREADSHEET_TOOLBAR } from './spreadsheet-toolbar';

const controls = SPREADSHEET_TOOLBAR.flatMap((g) => g.controls);
// A spreadsheet's title row always binds the zoom field (surface.md "Grid").
const ZOOM_ONLY = { zoom: true, fontSize: false, font: false, colour: false, choice: false };

// docs/specs/029-sheets/surface.md "Toolbar".
describe('SPREADSHEET_TOOLBAR', () => {
  it('lays Google’s groups out in Google’s order', () => {
    expect(SPREADSHEET_TOOLBAR.map((g) => g.label)).toEqual([
      'History',
      'View',
      'Number',
      'Font',
      'Text',
      'Cell',
      'Alignment',
      'Insert',
      'View',
    ]);
    expect(controls.map((c) => c.label)).toEqual([
      'Search the Menus',
      'Undo',
      'Redo',
      'Print',
      'Paint Format',
      'Zoom',
      'Format as Currency',
      'Format as Percent',
      'Decrease Decimal Places',
      'Increase Decimal Places',
      'More Formats',
      'Font',
      'Decrease Font Size',
      'Font Size',
      'Increase Font Size',
      'Bold',
      'Italic',
      'Strikethrough',
      'Text Colour',
      'Fill Colour',
      'Borders',
      'Merge Cells',
      'Horizontal Align',
      'Vertical Align',
      'Text Wrapping',
      'Text Rotation',
      'Insert Link',
      'Insert Comment',
      'Insert Chart',
      'Create a Filter',
      'Functions',
      'Hide the Menus',
    ]);
  });

  it('shares its menu item’s id and level where it runs one, and names only registry shortcuts', () => {
    const items = new Map(
      catalogueItems(spreadsheetMenus('ods', 'en-GB')).map(({ item }) => [item.id, item]),
    );
    for (const id of [
      'undo',
      'redo',
      'number-currency',
      'number-percent',
      'bold',
      'italic',
      'create-a-filter',
    ])
      expect(controls.find((c) => c.id === id)!.level).toBe(items.get(id)!.level);
    const registry = SPREADSHEET_SHORTCUTS.map((r) => r.id);
    for (const c of controls) if (c.shortcut) expect(registry).toContain(c.shortcut);
  });

  it('shows a Viewer Search the Menus, Print where bound, Zoom and Hide the Menus', () => {
    const seen = visibleToolbar(
      SPREADSHEET_TOOLBAR,
      'view',
      // Print, as useSpreadsheetPrint binds it for anyone who reads (files-and-print.md "Print").
      {
        'search-the-menus': { run: () => {} },
        print: { run: () => {} },
        // Hide the Menus, as the title row binds it for anyone (surface.md "Layout", D808).
        'hide-the-menus': { run: () => {} },
      },
      ZOOM_ONLY,
    )
      .flatMap((g) => g.controls)
      .map((c) => c.label);
    expect(seen).toEqual(['Search the Menus', 'Print', 'Zoom', 'Hide the Menus']);
  });

  it('shows a Participant also Undo, Redo, Insert Comment and Functions where bound', () => {
    const run = () => {};
    const seen = visibleToolbar(
      SPREADSHEET_TOOLBAR,
      'participate',
      {
        'search-the-menus': { run },
        print: { run },
        undo: { run },
        redo: { run },
        // Insert Comment, as useSpreadsheetComments binds it for a commenter (review.md "In the grid").
        'insert-comment': { run },
        'hide-the-menus': { run },
      },
      ZOOM_ONLY,
      // Functions (Σ), as spreadsheetChoices binds Insert › Function's menu for a writer (inserted-objects.md).
      ['functions'],
    )
      .flatMap((g) => g.controls)
      .map((c) => c.label);
    expect(seen).toEqual([
      'Search the Menus',
      'Undo',
      'Redo',
      'Print',
      'Zoom',
      'Insert Comment',
      'Functions',
      'Hide the Menus',
    ]);
  });
});
