// Whether a tab has something that shows cards: a board or a view (docs/specs/026-plan/items.md "The Plan strip").
// Plan mode's bottom-right strip shows only while it does. Pure.
import type { Element } from '@livedoc/document';

export function showsCards(elements: readonly Element[]): boolean {
  return elements.some(
    (el) => el.type === 'shape' && (el.shape === 'plan-board' || el.shape === 'plan-view'),
  );
}
