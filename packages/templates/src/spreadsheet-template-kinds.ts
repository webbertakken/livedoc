// The spreadsheet templates' kinds (docs/specs/029-sheets/templates.md "The templates"), names only, so whatever
// counts or routes a new document by its template (New Document's telemetry, its content) never carries the Plan
// catalogue's tabs. The Plan catalogue says the same (`isSpreadsheetPlanTemplate`); a test keeps the two in step.
export const SPREADSHEET_TEMPLATE_KINDS = [
  'blank-spreadsheet',
  'budget-planner',
  'timesheet',
  'contact-list',
  'task-tracker',
  'invoice',
  'expense-report',
  'loan-calculator',
  'sales-pipeline',
  'inventory',
  'guest-list',
  'grade-book',
  'habit-tracker',
] as const;
export type SpreadsheetTemplateKind = (typeof SPREADSHEET_TEMPLATE_KINDS)[number];

/** Whether New Document makes `kind` as a spreadsheet: Blank Spreadsheet or a spreadsheet template. */
export const isSpreadsheetTemplateKind = (kind: unknown): kind is SpreadsheetTemplateKind =>
  (SPREADSHEET_TEMPLATE_KINDS as readonly unknown[]).includes(kind);
