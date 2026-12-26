// Where a person answers without the others knowing what (docs/specs/012-collaboration/unsigned-contributions.md "The
// pointer"): over an idea box, or an estimate card not revealed. Their pointer there would say it for them, under their
// name, so it is not sent.
import { isBoxed, type Element } from '@livedoc/document';

const asksInPrivate = (el: Element): boolean =>
  el.type === 'shape' &&
  (el.shape === 'idea-box' || (el.shape === 'estimate' && el.responsesRevealed !== true));

/** Whether a point of the canvas lies over an element that asks in private. */
export function overPrivateAnswer(
  elements: readonly Element[],
  at: { x: number; y: number },
): boolean {
  return elements.some(
    (el) =>
      asksInPrivate(el) &&
      isBoxed(el) &&
      at.x >= el.x &&
      at.x <= el.x + el.width &&
      at.y >= el.y &&
      at.y <= el.y + el.height,
  );
}
