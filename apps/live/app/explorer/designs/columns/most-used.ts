// Which documents stand on Home's line, and how many the width holds (docs/specs/013-workspace/explorer-designs.md
// "Columns"). Pure.
import type { JumpBackInItem } from '../../home/home-model';
import type { PaneDocument } from '../../views';

/** The least a picture is wide on the line: its name still reads. */
export const PICTURE_MIN_PX = 116;
export const GAP_PX = 12;
/** On a phone the line scrolls, so it holds more than fit. */
export const PHONE_PICTURES = 10;
/** The most the read behind Home can fill (HOME_WITHIN_REACH_SENT). */
const LINE_MAX = 16;

export function picturesAcross(width: number): number {
  return Math.min(LINE_MAX, Math.max(1, Math.floor((width + GAP_PX) / (PICTURE_MIN_PX + GAP_PX))));
}

/** The listed documents used on the most days, equal ones the latest used first; one never used is no candidate. */
export function mostUsedOf(
  documents: readonly PaneDocument[],
  used: readonly Pick<JumpBackInItem, 'documentId' | 'useDays' | 'lastUsedAt'>[],
  count: number,
): PaneDocument[] {
  const listed = new Map(documents.map((document) => [document.id, document]));
  return [...used]
    .filter((item) => item.useDays > 0)
    .sort((a, b) => b.useDays - a.useDays || b.lastUsedAt - a.lastUsedAt)
    .flatMap((item) => listed.get(item.documentId) ?? [])
    .slice(0, count);
}
