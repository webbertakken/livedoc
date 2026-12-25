// The year ribbon's arithmetic (docs/specs/013-workspace/explorer-designs.md "Daybook"): how many documents changed in
// each of the last weeks and by whose hand, and where an instant stands on the ribbon.
import { isGeneratedSource } from '@livedoc/api-schema';
import type { PaneDocument } from '../../views';
import { startOfWeek } from '../kit/time-groups';

/** A year of weeks and the one it opens in. */
export const RIBBON_WEEKS = 53;
const WEEK_MS = 7 * 86_400_000;

export type RibbonWeek = {
  /** Its Monday. */
  from: number;
  byHand: number;
  generated: number;
  /** The month it opens, on the first week that starts in it. */
  month: string | null;
};

export function ribbonWeeks(
  docs: readonly Pick<PaneDocument, 'savedAt' | 'source'>[],
  now: number,
): RibbonWeek[] {
  const weeks: RibbonWeek[] = [];
  let monday = startOfWeek(now);
  for (let i = 0; i < RIBBON_WEEKS; i += 1) {
    weeks.push({ from: monday, byHand: 0, generated: 0, month: null });
    // By calendar days, so a clock change never shifts a Monday.
    const previous = new Date(monday);
    previous.setDate(previous.getDate() - 7);
    monday = previous.getTime();
  }
  for (const doc of docs) {
    const week = weeks[weekIndexOf(doc.savedAt, now)];
    if (!week) continue;
    if (isGeneratedSource(doc.source)) week.generated += 1;
    else week.byHand += 1;
  }
  // A month is named on its first week, which newest first is the last one listed; a month the year cuts off is not.
  weeks.forEach((week, i) => {
    const older = weeks[i + 1];
    if (older && new Date(older.from).getMonth() !== new Date(week.from).getMonth())
      week.month = new Date(week.from).toLocaleDateString('en-GB', { month: 'short' });
  });
  return weeks;
}

/** The week an instant falls in, counted back from this one. */
export function weekIndexOf(at: number, now: number): number {
  return Math.max(0, Math.round((startOfWeek(now) - startOfWeek(at)) / WEEK_MS));
}

/** A bar's length, 0 to 1: the root of its share, so one busy import never flattens the rest. */
export function barShare(count: number, most: number): number {
  return most === 0 ? 0 : Math.sqrt(count / most);
}
