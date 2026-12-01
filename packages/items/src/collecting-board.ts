// The board that collects a kind of canvas record (docs/specs/026-plan/linked-boards.md "The link"). A leaf, so the
// editor can find a document's Actions board without the rest of the board's code.
import type { LinkedRecordKind, PlanBoardSetup } from './board';

// The first board in `boards` (document order) that collects `kind`.
export function collectingBoard<T extends { setup: PlanBoardSetup }>(
  boards: Iterable<T>,
  kind: LinkedRecordKind,
): T | undefined {
  for (const b of boards) if (b.setup.collects === kind) return b;
  return undefined;
}
