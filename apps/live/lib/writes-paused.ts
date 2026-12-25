// Whether the server takes no changes from here for now (docs/specs/016-platform/written-rows.md "What a person
// reads"): the api says so on a refused change, a room to the session that sent one. A module store, as `save-health.ts`:
// what holds a change back, what sends it again and what says so all read it here.
import { useSyncExternalStore } from 'react';
import { debugLog } from '@/lib/debug-log';

/** Changes are tried again at least this often, as a person may have signed in or a ceiling been raised. */
export const PAUSE_RETRY_MAX_MS = 5 * 60_000;
/** A pause shorter than this is a hiccup of the counter: held and sent again, and not worth a word. */
const SAID_FROM_MS = 2 * 60_000;
/** Everybody's pause ends at the same midnight: each page comes back at a moment of its own within this. */
const SPREAD_MS = 60_000;

type Paused = { readonly until: number; readonly said: boolean; readonly retryAt: number };

let paused: Paused | null = null;
let held = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const tell = (): void => {
  for (const listener of listeners) listener();
};

function tryAgain(): void {
  timer = null;
  held = false;
  const left = paused ? paused.until - Date.now() : 0;
  if (left <= 0) paused = null;
  // With nothing waiting to be refused again, its end still has to be noticed.
  else timer = setTimeout(tryAgain, left);
  debugLog('[writes-paused] trying again', { over: paused === null });
  tell();
}

/** The server refused a change until `until` (ms). */
export function noteWritesPaused(until: number, random: () => number = Math.random): void {
  const now = Date.now();
  if (!(until > now)) return;
  if (!held || paused?.until !== until)
    debugLog('[writes-paused]', { until: new Date(until).toISOString() });
  const wait = Math.min(until - now + random() * SPREAD_MS, PAUSE_RETRY_MAX_MS);
  paused = {
    until,
    said: paused?.said === true || until - now >= SAID_FROM_MS,
    retryAt: now + wait,
  };
  held = true;
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(tryAgain, wait);
  tell();
}

/** The server took a change: whatever paused them is over. */
export function noteWritesTaken(): void {
  if (!paused && !held) return;
  if (timer !== null) clearTimeout(timer);
  timer = null;
  paused = null;
  held = false;
  debugLog('[writes-paused] over');
  tell();
}

/** Whether a change is held back now rather than sent. */
export const areWritesHeld = (): boolean => held;

/** Milliseconds until a held change is sent again; none while nothing is held. */
export const writesHeldForMs = (): number =>
  held && paused ? Math.max(0, paused.retryAt - Date.now()) : 0;

/** When changes are taken again, while that is worth saying; else null. */
export const writesPausedUntil = (): number | null => (paused?.said ? paused.until : null);

export function subscribeWritesPaused(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** writesPausedUntil, drawn again when it changes. */
export const useWritesPausedUntil = (): number | null =>
  useSyncExternalStore(subscribeWritesPaused, writesPausedUntil, () => null);

/** The moment as this person's clock shows it, e.g. `01:00`. */
export const pausedUntilTime = (until: number): string =>
  new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
