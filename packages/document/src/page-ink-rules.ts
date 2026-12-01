// Which colours of an element re-inking measures, and how (docs/specs/007-editor/
// docs/specs/034-text-documents/migration.md "Pages mode removed"): the floors and targets of text, lines, marks and cards, the
// shape kinds each rule reaches, and the elements left as they are. Pure.
import { isOpaqueHex } from './page-ink-contrast';
import type { BoxedElement, Element } from './index';

// The least contrast `legibleOn` keeps a colour at by default (an article's accent): WCAG 2.2
// SC 1.4.3 large text. Re-inking holds a page's text to AA instead (PAGE_INK_CONTRAST).
export const PAGE_INK_FLOOR = 3;
// Text on a page is re-inked below this, a soft heading included: on a new fill every word reads
// at least at AA. WCAG 2.2 SC 1.4.3 AA.
export const PAGE_INK_CONTRAST = 4.5;

export type InkRole = 'text' | 'line' | 'mark' | 'card';

/** The fill a box's label sits on: a lane's title strip when it has one of its own, else the
 *  box's fill. */
export function labelFill(el: BoxedElement, fill: string): string {
  if (el.type === 'shape' && el.shape === 'lane' && isOpaqueHex(el.headerFill))
    return el.headerFill;
  return fill;
}

/** Whether an element carries a label of its own. */
export function hasLabel(el: Element): boolean {
  return (
    typeof (el as { label?: unknown }).label === 'string' &&
    (el as { label: string }).label.trim() !== ''
  );
}
