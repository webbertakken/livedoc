// Thread cards in a margin (docs/specs/012-collaboration/review-surfaces.md "Comment threads"): each card level with
// its anchor, stacked down where two would overlap, the selected one level with its anchor and the others making room.
// Pure; a text document's margin and a PDF's place their cards by it.

/** A card a margin places: its id, the top its anchor wants, and its height, in px. */
export type CardWanted = { readonly id: string; readonly top: number; readonly height: number };

/** The gap between two cards that would overlap, in px (review-surfaces.md "Comment threads"). */
export const CARD_GAP_PX = 8;

/**
 * Each card's top, in the order given (their anchors' order): none overlapping, each at least `gap` below the one
 * before; the selected card level with its anchor, the cards above it moved up to make room, those below it down.
 */
export function stackCards(
  wanted: readonly CardWanted[],
  selected: string | null,
  gap = CARD_GAP_PX,
): Map<string, number> {
  const tops = new Map<string, number>();
  const at = selected === null ? -1 : wanted.findIndex((c) => c.id === selected);
  const pivot = Math.max(at, 0);
  if (wanted.length === 0) return tops;
  tops.set(wanted[pivot]!.id, wanted[pivot]!.top);
  for (let i = pivot + 1; i < wanted.length; i += 1) {
    const above = wanted[i - 1]!;
    tops.set(wanted[i]!.id, Math.max(wanted[i]!.top, tops.get(above.id)! + above.height + gap));
  }
  for (let i = pivot - 1; i >= 0; i -= 1) {
    const below = wanted[i + 1]!;
    tops.set(
      wanted[i]!.id,
      Math.min(wanted[i]!.top, tops.get(below.id)! - wanted[i]!.height - gap),
    );
  }
  return tops;
}
