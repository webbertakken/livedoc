// Which ceiling a write would pass (docs/specs/016-platform/written-rows.md "Ceilings"), as pure arithmetic.
import {
  GROUP_GRACE_ROWS,
  GROUP_ROWS_PER_DAY,
  GROUP_STOPS_AT_ROWS,
  PAYER_GRACE_ROWS,
  PAYER_ROWS_PER_DAY,
  SHARES,
  type CappedGroup,
} from './ceilings';

/** `payer`: his own; `group`: everybody's of his kind; `mark`: all of docs.nu's. */
export type FullCeiling = 'payer' | 'group' | 'mark';

/** `goesOn`: what goes on past a ceiling, which has a grace beyond it. */
export function payerIsFull(
  group: CappedGroup,
  used: number,
  rows: number,
  goesOn: boolean,
): boolean {
  return used + rows > PAYER_ROWS_PER_DAY[group] + (goesOn ? PAYER_GRACE_ROWS : 0);
}

/** What one payer may write of a day that holds `written` already. */
export function shareOf(group: CappedGroup, written: { group: number; all: number }): number {
  const filled = Math.max(
    written.group / GROUP_ROWS_PER_DAY[group],
    written.all / GROUP_STOPS_AT_ROWS[group],
  );
  const { share } = SHARES.find(({ from }) => filled >= from)!;
  return PAYER_ROWS_PER_DAY[group] * share;
}

export function groupIsFull(
  group: CappedGroup,
  used: { group: number; all: number },
  rows: number,
  goesOn: boolean,
): Exclude<FullCeiling, 'payer'> | null {
  const grace = goesOn ? GROUP_GRACE_ROWS : 0;
  if (used.group + rows > GROUP_ROWS_PER_DAY[group] + grace) return 'group';
  if (used.all + rows > GROUP_STOPS_AT_ROWS[group] + grace) return 'mark';
  return null;
}
