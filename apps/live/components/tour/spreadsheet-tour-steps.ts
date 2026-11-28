// The steps of the Spreadsheet tour (docs/specs/029-sheets/spreadsheet-tour.md "The steps"): it points and changes
// nothing, on the person's own spreadsheet: A1, the formula bar with its Name box, the menu bar, the toolbar and the
// sheet bar's Add Sheet, every one of which each sheet of a spreadsheet has.
import { stepTelemetryType, type TourStepOf } from './tour-step';

// The tour does nothing to the spreadsheet, so its steps need nothing from the host.
export type SpreadsheetTourApi = Record<string, never>;

export type SpreadsheetTourStep = TourStepOf<SpreadsheetTourApi>;

// The open sheet, once drawn: the grid's parts are looked for inside it, never in a dialog or another surface.
const SHEET = '[data-spreadsheet-surface="ready"]';

const STEPS: SpreadsheetTourStep[] = [
  {
    id: 'spreadsheet',
    title: 'Your Spreadsheet',
    body: 'A workbook of sheets, saved as an open file and worked on together.',
  },
  {
    id: 'cells',
    title: 'Type Into Cells',
    body: 'Click a cell and type. Enter moves down, Tab across, and numbers, dates and percentages are read as typed.',
    // Cell A1 alone, not the grid (SheetCells marks it); scrolled out of view, the step is skipped.
    selector: () => `${SHEET} [data-sheet-a1]`,
  },
  {
    id: 'formula-bar',
    title: 'Formulas and the Name Box',
    body: 'Start a cell with = for a formula, and click cells to point at them. The Name box shows where you are and goes to any cell you type.',
    selector: () => `${SHEET} [data-sheet-formula-bar]`,
  },
  {
    id: 'menus',
    title: 'Every Command',
    body: 'The menus hold everything a spreadsheet does. Help › Search the Menus finds any command by name.',
    selector: () => '[role="menubar"][aria-label="Menu bar"]',
    // On a phone the menus are in More.
    mobileSkip: true,
  },
  {
    id: 'toolbar',
    title: 'The Toolbar',
    body: 'What you reach for most, on the selected cells: number formats, fonts, colours, borders, alignment and charts.',
    selector: () => '[role="toolbar"][aria-label="Toolbar"]',
  },
  {
    id: 'add-sheet',
    title: 'More Sheets',
    body: "Add Sheet adds another sheet to this spreadsheet. A sheet's tab menu renames, colours, copies or hides it.",
    selector: () => 'button[aria-label="Add Sheet"]',
  },
  {
    id: 'outro',
    card: 'outro',
    title: 'That Is Your Spreadsheet',
    body: 'Nothing in it was changed. Take this tour again from Start Spreadsheets Tour, at the top right.',
  },
];

export function spreadsheetTourSteps(): SpreadsheetTourStep[] {
  return STEPS;
}

export const spreadsheetTourStepTelemetryType = (id: string) =>
  stepTelemetryType('SpreadsheetTourStep', id);
