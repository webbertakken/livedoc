// Every bound the sheets engine, the sheet store and the editor share
// (docs/specs/029-sheets/formulas.md). Each value's provenance
// and safe range sit beside it; a change starts in the spec.

// A new sheet's grid.
export const SHEET_ROWS_NEW = 100;
export const SHEET_COLS_NEW = 26;

// The grid's ceiling.
export const SHEET_ROWS_MAX = 10_000;
export const SHEET_COLS_MAX = 200;

// Cells with an input or a format, and their stored bytes, per sheet and per document.
export const SHEET_CELLS_MAX = 50_000;
export const SHEET_BYTES_MAX = 4 * 1024 * 1024;
export const DOCUMENT_SHEETS_MAX = 200;
export const DOCUMENT_CELLS_MAX = 200_000;

// One cell's input, and a formula's length and nesting.
export const INPUT_MAX = 10_000;
export const FORMULA_MAX = 8_000;
export const FORMULA_DEPTH_MAX = 64;

// A sheet's title: a spreadsheet's sheet names run to 100 (docs/specs/029-sheets/spreadsheet.md, SHEET_NAME_MAX), and a
// Plan Sheet's title shares the bound.
export const SHEET_TITLE_MAX = 100;
// The most rows and columns a freeze keeps in place (more would leave no room to scroll in a Sheet's frame).
export const SHEET_FREEZE_ROWS_MAX = 100;
export const SHEET_FREEZE_COLS_MAX = 26;
export const SHEET_MERGES_MAX = 1_000;
export const SHEET_SIZED_AXES_MAX = 5_000;

// One write's size: the editor splits a larger paste, fill or import.
export const SHEET_WRITE_CELLS_MAX = 5_000;
export const SHEET_WRITE_BYTES_MAX = 1024 * 1024;

// The evaluator's budgets: a hostile sheet costs at most this much per recalculation.
export const RECALC_READS_MAX = 5_000_000;
// What one request to a server works out of a workbook, all its cells together (docs/specs/029-sheets/performance.md
// "On a server"): two to three seconds of a processor. A reader's own browser has no such budget.
export const SERVER_READS_MAX = 3_000_000;

// Formula shapes whose parse is kept (formula/stored.ts), shared by every workbook open: a workbook holds far fewer
// distinct shapes than formulas (a filled column is one). Past it the oldest shape is parsed again when next read;
// safe from 1,000 (more parsing) to 200,000 (more memory).
export const AST_SHAPES_MAX = 50_000;
export const RANGE_CELLS_MAX = 1_000_000;
export const ARRAY_CELLS_MAX = 100_000;
export const TEXT_RESULT_MAX = 10_000;
export const REGEX_WORK_MAX = 10_000_000;
// The backtracking a pattern's repeats may cost on a text, as regex-cost.ts estimates it. Measured against it:
// `(a+)+$` on 24 characters (1.7e7) took 317 ms, `((a+)+)+$` on 16 (4.3e7) 401 ms, `.*a.*a.*a.*a.*a.*b` on 40 (5.7e6)
// 110 ms, so this budget keeps the worst a cell can ask for to a few hundred milliseconds. Safe range: 1e6 to 3e7.
export const REGEX_BACKTRACK_MAX = 10_000_000;
// RE2 patterns kept translated (formula/functions/text-patterns.ts); a sheet's REGEX formulas share a few. Each is a
// pattern's length or a few class ranges more; safe from 16 to 10,000.
export const RE2_CACHE_MAX = 256;
// The values a SPARKLINE draws, the first ones (charts.md "Sparklines": a chart's per-series figure); safe from 100
// to 100,000.
export const SPARKLINE_POINTS_MAX = 10_000;

// A new sheet's sizes, and the smallest a person can drag to.
export const COLUMN_WIDTH_NEW = 120;
export const ROW_HEIGHT_NEW = 28;
export const COLUMN_WIDTH_MIN = 24;
export const ROW_HEIGHT_MIN = 18;
export const AXIS_SIZE_MAX = 2_000;
// How deep groups of rows or columns nest (grid-and-editing.md "Groups and the outline", D159): XLSX's most.
export const OUTLINE_DEPTH_MAX = 7;
// A stored card table's shape (sheet.md "Card tables"): how many a sheet held, and how many rows each linked.
export const CARD_TABLES_MAX = 8;
export const CARD_TABLE_ROWS_MAX = 2_000;
// Named ranges (docs/specs/029-sheets/sheet.md "Named ranges"): a name's length and how many a sheet holds.
export const RANGE_NAME_MAX = 60;
export const RANGE_NAMES_MAX = 100;

// Decimals a number format may show.
export const DECIMALS_MAX = 10;

// Validation and format rules (docs/specs/029-sheets/data-validation.md).
export const VALIDATION_RULES_MAX = 200;
export const FORMAT_RULES_MAX = 100;
export const DROPDOWN_OPTIONS_MAX = 500;
export const DROPDOWN_OPTION_MAX = 255;
export const VALIDATION_HELP_MAX = 255;
export const FORMAT_RULE_FORMULA_MAX = 1_000;
// A condition's value in a format rule (conditional-formatting.md "Limits").
export const FORMAT_RULE_VALUE_MAX = 255;
// Alternating colours on a sheet (formatting.md "Alternating colours").
export const BANDINGS_MAX = 100;
// A format rule's rectangles, its anchor among them (conditional-formatting.md "Limits", D214).
export const FORMAT_RULE_RANGES_MAX = 100;
// A Custom number format's code: Excel's own ceiling, so a code any file carries fits (standard-mapping.md
// "Number formats in the file").
export const FORMAT_CODE_MAX = 255;
