// How many rows a day may cost (docs/specs/016-platform/written-rows.md "Ceilings"). Cloudflare asks one dollar for a
// million rows written. Provenance: a normal day of all of docs.nu writes 50,000 rows, its busiest 513,000 (25 November
// to 25 December 2026); the largest sheet's import (SHEET_CELLS_MAX) 100,000.
import type { PayerGroup } from './payer';

const MILLION = 1_000_000;

/** The groups a ceiling can stop; the operator and the house are counted and never stopped. */
export type CappedGroup = Exclude<PayerGroup, 'operator' | 'house'>;

/** One payer's rows a day: a guest's whole network, or one account. Safe range 500,000 to 5 million. */
export const PAYER_ROWS_PER_DAY: Record<CappedGroup, number> = {
  guest: 1 * MILLION,
  'new-account': 1 * MILLION,
  account: 2 * MILLION,
};

/**
 * The fuller the day, the smaller what one payer may take of it, so a few cannot close it for everybody: his ceiling
 * times `share` once `from` of his group's day is written. By these it takes 40 networks to use up all guests' day, 40
 * new accounts to use up theirs, and 80 older accounts to reach the last mark (default).
 */
export const SHARES: readonly { readonly from: number; readonly share: number }[] = [
  { from: 0.75, share: 0.1 },
  { from: 0.5, share: 0.25 },
  { from: 0, share: 1 },
];

/**
 * The most one payer holds at once for changes that have not run yet: five of the largest
 * writes of a sheet as they are weighed (SHEET_WRITE_CELLS_MAX). A heavier change holds this much. Safe range 100,000 to a payer's ceiling.
 */
export const HELD_ROWS_MAX = 250_000;

/**
 * Bytes that cost in a year what a written row costs once: 0.20 dollars a GB each month (a room's database, December
 * 2026) against a millionth of a dollar. A room's growth counts as rows by it, so a guest's network makes its rooms
 * grow by 400 MB a day at most, all guests together by 4 GB. Safe range 200 to 4,000.
 */
export const KEPT_BYTES_PER_ROW = 400;

/** How long to wait when rows others hold, and may yet give back, stand in the way. */
export const HELD_PAUSE_MS = 60_000;

/** A whole group's rows a day; the older accounts have only the mark below. Safe range 5 to 50 million. */
export const GROUP_ROWS_PER_DAY: Record<CappedGroup, number> = {
  guest: 10 * MILLION,
  'new-account': 10 * MILLION,
  account: Number.POSITIVE_INFINITY,
};

/**
 * The rows of all of docs.nu in a day past which a group writes no more: the bill Webber can count on. The last one is
 * the most a day can cost, his own writing apart. Rising in this order; safe range 10 to 100 million.
 */
export const GROUP_STOPS_AT_ROWS: Record<CappedGroup, number> = {
  guest: 15 * MILLION,
  'new-account': 25 * MILLION,
  account: 40 * MILLION,
};

/** All of docs.nu's rows in a day at which the operator is told, before anybody is stopped. */
export const EARLY_WARNING_ROWS = 5 * MILLION;

/**
 * What goes on past a ceiling (signing in, opening, exporting, deleting) has this much beyond it, a payer and a group:
 * far above what a person needs, and still an end. Safe range 50,000 to 1 million a payer.
 */
export const PAYER_GRACE_ROWS = 200_000;
export const GROUP_GRACE_ROWS = 1 * MILLION;

/**
 * A room that a timer keeps awake costs a row for each of these: 1.6 rows a second (128 MB at 12.50 dollars a million
 * GB-s), and 0.4 for its calls to the counters. Safe range 250 to 625.
 */
export const MS_AWAKE_PER_ROW = 500;

/**
 * Frames that cost what a row does: 0.75 of it is Cloudflare's price (a request for every 20 frames, at 0.15 dollars a
 * million), the rest the room's time. Safe range 50 to 130.
 */
export const FRAMES_PER_ROW = 100;

/** Accounts younger than this share a ceiling (default: a week). */
export const NEW_ACCOUNT_MS = 7 * 86_400_000;
