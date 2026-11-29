// A horizontal line (docs/specs/034-text-documents/objects.md "Horizontal line"): an empty paragraph whose bottom border
// runs across the text width.
import type { BorderLine } from './props';

/** The line: solid, 1 pt wide, grey, 1 pt below its empty paragraph (default). */
export const HORIZONTAL_LINE: BorderLine = { width: 1, dash: 'solid', color: '#a6a6a6', space: 1 };
