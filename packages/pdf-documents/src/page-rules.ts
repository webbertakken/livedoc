// A page's rules (docs/specs/035-pdf-documents/fields.md "The page's lines and boxes"): the lines, boxes and circles its own
// content draws, in page points, read by the engine as a fill mark or a field first needs them.
import type { Box, Segment } from './mark';

export type PageRules = {
  /** Its level and upright lines, each from one end to the other. */
  readonly lines: readonly Segment[];
  /** Its level rectangles drawn as one, each `[left, bottom, right, top]`. */
  readonly boxes: readonly Box[];
  /** Its circles, each the box around it. */
  readonly circles: readonly Box[];
  /** Whether the page held more than `PDF_PAGE_RULES_MAX` and the rest were cut. */
  readonly cut: boolean;
};

export const PageRules = {
  none: (): PageRules => ({ lines: [], boxes: [], circles: [], cut: false }),
} as const;
