// Every spreadsheet function under its catalogue category, Google's then LiveDoc's own, with what it takes, what it
// does and an example (docs/specs/018-help/help-app.md "The spreadsheet's guides"), from the engine's own catalogues:
// the categories are FUNCTION_CATEGORY's, so the list never names a function the grid lacks, or misses one.
import { FUNCTION_CATEGORIES, FUNCTION_CATEGORY } from '@livedoc/sheets';
import { FunctionTables } from './FunctionTables';

// The categories' headings, as Insert › Function names them (Title Case).
const HEADING: Partial<Record<string, string>> = { 'Plan cards': 'Plan Cards' };

const GROUPS = FUNCTION_CATEGORIES.map(
  (category) =>
    [
      HEADING[category] ?? category,
      Object.keys(FUNCTION_CATEGORY).filter((name) => FUNCTION_CATEGORY[name] === category),
    ] as const,
);

export function SpreadsheetFunctionList() {
  return <FunctionTables groups={GROUPS} />;
}
