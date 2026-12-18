// A selection holding mind nodes (docs/specs/009-elements/mind-node.md "Several nodes selected"): the nodes its Mind
// Map menu acts on, and what that menu offers and ticks. Pure; the editor's menu and the mind map setters read it.
import { mindDirectionChoices, type MindDirectionChoice } from './mind-direction-choice';
import type { MindSpacing } from './mind-flow';
import { isMindGroupFrame } from './mind-group';
import { isMindNode, mindRootOf, mindSpacingOf } from './mind-map';
import type { Element, ShapeElement } from './index';

/** What a mind selection's Branching and Spacing offer and tick, and the one map it is in. */
export type MindSelectionChoices = {
  flowRows: readonly MindDirectionChoice[];
  /** The direction every node holds, or null when they differ. */
  flow: MindDirectionChoice | null;
  /** The spacing every map shares, or null when they differ. */
  spacing: MindSpacing | null;
  /** The root of the one map every node is in, or null when the nodes span maps. */
  mapRoot: ShapeElement | null;
};

/**
 * The mind nodes `selection` acts on through the Mind Map menu, in document order: every selected mind node and every
 * member of a selected group's frame. Everything else in it (lines, strokes, boxes, other frames) is passed over.
 * Null when there are none, so the menu offers no Mind Map row.
 */
export function mindSelectionNodes(
  elements: readonly Element[],
  selection: readonly Element[],
): ShapeElement[] | null {
  const picked = new Set(selection.map((el) => el.id));
  const groups = new Set(selection.filter(isMindGroupFrame).map((el) => el.id));
  const nodes = elements.filter(
    (el): el is ShapeElement =>
      isMindNode(el) && (picked.has(el.id) || (!!el.mindGroup && groups.has(el.mindGroup))),
  );
  return nodes.length > 0 ? nodes : null;
}

// The one value every item shares, or null when they differ.
function shared<T>(values: readonly T[]): T | null {
  return values.every((v) => v === values[0]) ? (values[0] ?? null) : null;
}

/** What the Mind Map menu offers and ticks for the mind nodes `nodes` (at least one). */
export function mindSelectionChoices(
  elements: Element[],
  nodes: readonly ShapeElement[],
): MindSelectionChoices {
  const choices = nodes.map((n) => mindDirectionChoices(elements, n));
  const flowRows = choices.reduce<readonly MindDirectionChoice[]>(
    (rows, c) => rows.filter((row) => c.rows.includes(row)),
    choices[0]?.rows ?? [],
  );
  const roots = [
    ...new Map(nodes.map((n) => mindRootOf(elements, n)).map((r) => [r.id, r])).values(),
  ];
  return {
    flowRows,
    flow: shared(choices.map((c) => c.selected)),
    spacing: shared(roots.map((r) => mindSpacingOf(elements, r))),
    mapRoot: roots.length === 1 ? roots[0]! : null,
  };
}
