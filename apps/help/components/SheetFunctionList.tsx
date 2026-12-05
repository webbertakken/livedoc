// Every Sheet function, family by family, with what it takes, what it does and an example
// (docs/specs/029-sheets/sheet.md "Help"), from the formula engine's own catalogue.
import { FUNCTION_FAMILIES } from '@livedoc/sheets';
import { FunctionTables } from './FunctionTables';

const GROUPS = FUNCTION_FAMILIES.map(([family, fns]) => [family, Object.keys(fns)] as const);

export function SheetFunctionList() {
  return <FunctionTables groups={GROUPS} />;
}
