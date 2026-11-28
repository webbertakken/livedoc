import { describe, expect, it } from 'vitest';
import {
  spreadsheetTourStepTelemetryType,
  spreadsheetTourSteps,
} from './spreadsheet-tour-steps';

// The Spreadsheet tour's steps (docs/specs/029-sheets/spreadsheet-tour.md "The steps"): it points at what every sheet of
// a spreadsheet has and changes nothing.

const steps = spreadsheetTourSteps();
const step = (id: string) => steps.find((s) => s.id === id)!;

describe('spreadsheetTourSteps', () => {
  it('walks from the spreadsheet through its cells, formula bar, menus, toolbar and sheets to its last card', () => {
    expect(steps.map((s) => s.id)).toEqual([
      'spreadsheet',
      'cells',
      'formula-bar',
      'menus',
      'toolbar',
      'add-sheet',
      'outro',
    ]);
    expect(steps.at(-1)?.card).toBe('outro');
  });

  it('opens on a card of its own, with no ring round the grid', () => {
    expect(step('spreadsheet').selector).toBeUndefined();
    expect(step('spreadsheet').target).toBeUndefined();
  });

  it('rings A1 and the formula bar of the open sheet, never another surface', () => {
    expect(step('cells').selector!({})).toBe('[data-spreadsheet-surface="ready"] [data-sheet-a1]');
    expect(step('formula-bar').selector!({})).toBe(
      '[data-spreadsheet-surface="ready"] [data-sheet-formula-bar]',
    );
  });

  it('rings the menu bar, the toolbar and Add Sheet by their names', () => {
    expect(step('menus').selector!({})).toBe('[role="menubar"][aria-label="Menu bar"]');
    expect(step('toolbar').selector!({})).toBe('[role="toolbar"][aria-label="Toolbar"]');
    expect(step('add-sheet').selector!({})).toBe('button[aria-label="Add Sheet"]');
  });

  it('leaves the menus out on a phone, where they are in More', () => {
    expect(steps.filter((s) => s.mobileSkip).map((s) => s.id)).toEqual(['menus']);
  });

  it('prepares and cleans up nothing: the spreadsheet is left as it was', () => {
    expect(steps.every((s) => !s.prepare && !s.cleanup)).toBe(true);
  });

  it('names each step view after its id', () => {
    expect(spreadsheetTourStepTelemetryType('formula-bar')).toBe('SpreadsheetTourStepFormulaBar');
    expect(spreadsheetTourStepTelemetryType('add-sheet')).toBe('SpreadsheetTourStepAddSheet');
  });
});
