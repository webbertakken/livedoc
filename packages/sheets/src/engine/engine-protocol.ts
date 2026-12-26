// What the page and its Web Worker say to each other (docs/specs/029-sheets/formulas.md "Recalculation"). The page
// sends its sheets and every change to them; the Worker, the only engine, answers with which cells are waiting and
// then their new values, in parts. Every message the page sends carries a rising \`rev\`; an answer names the last rev
// it has taken in, so values worked out before a sheet's rows or columns moved are dropped.
import type { FileMeaning } from '../formula/meaning';
import type { Value } from '../formula/values';
import type { ImportAccess, ImportAnswer, ImportAsk } from '../imports/import-request';
import type { SheetCellJson, SheetJson } from '../sheet-json';
import type { Iteration } from './loops';
import type { NamedFunction } from '../named-functions';
import type { ImportFamily } from './import-book';

export type EngineLimits = 'plan' | 'spreadsheet';

export type EngineIn =
  | {
      t: 'load';
      rev: number;
      sheets: SheetJson[];
      locale: string;
      // A spreadsheet's time zone (formulas.md "Locale"); absent, the viewer's.
      timeZone?: string;
      // A spreadsheet's meaning (formulas.md, the file's meaning); absent, Google's.
      meaning?: FileMeaning;
      limits: EngineLimits;
      iteration: Iteration;
      // A spreadsheet's imports (imports.md): fetched by the page, access allowed, not yet, or not while it is saved
      // only in this browser; absent, none are fetched.
      imports?: ImportAccess;
      // A spreadsheet's named functions (formulas.md "Named functions"); absent, none.
      functions?: NamedFunction[];
    }
  // A sheet's cells changed: each named cell as it is now (no input and no format: emptied).
  | { t: 'cells'; rev: number; sheetId: string; cells: SheetCellJson[] }
  // Anything else about a sheet changed (rows, columns, title), or a sheet is new: the whole sheet.
  | { t: 'sheet'; rev: number; sheet: SheetJson }
  | { t: 'remove'; rev: number; sheetId: string }
  // The sheets' order changed (a spreadsheet's tabs moved): SHEET counts them so.
  | { t: 'order'; rev: number; sheetIds: string[] }
  | { t: 'iteration'; rev: number; iteration: Iteration }
  | { t: 'functions'; rev: number; functions: NamedFunction[] }
  | { t: 'tick'; rev: number }
  // An import's answer, for the ask of that key.
  | { t: 'imported'; rev: number; key: string; answer: ImportAnswer }
  | { t: 'imports-allowed'; rev: number }
  // The spreadsheet was synced to LiveDoc: its imports wait for Allow Access, or fetch when already allowed.
  | { t: 'imports-online'; rev: number; allowed: boolean }
  // The hour is up: every import still read is asked again.
  | { t: 'imports-refresh'; rev: number; family: ImportFamily };

/** A formula cell's value: [row, column, value], its whole array when it spills. */
export type CellValue = [number, number, Value];

export type EngineOut =
  // Cells whose value changed and whose new value is on its way; \`all\`: every formula cell.
  | { t: 'stale'; rev: number; sheetId: string; cells: [number, number][] }
  | { t: 'stale-all'; rev: number }
  | { t: 'values'; rev: number; sheetId: string; cells: CellValue[] }
  // Every waiting cell has its value.
  | { t: 'settled'; rev: number }
  // A spreadsheet's formulas read another document: every picture of the web its page may fetch, and fetches, shown or
  // not (imports.md "What the web is asked"). Sent before any value that tells what was read.
  | { t: 'web-images'; rev: number; urls: string[] }
  // Imports for the page to fetch and answer with `imported`.
  | { t: 'imports'; rev: number; asks: ImportAsk[] };
