// A thread's states (docs/specs/035-pdf-documents/comments.md "How a thread is kept": a thread's states): each state
// the thread was given, oldest first, with its giver and time, kept as a PDF thread's own field (`states`) beside the
// live kinds' shared shape. Giving one sets whether the thread is resolved in the same change; past the cap the oldest
// goes. A room takes a Participant's states only as their own, added (comments.md "How a thread is kept").
import * as Y from 'yjs';
import type { LiveThread } from '@livedoc/live-updates';
import { canonical } from './canonical';
import { PDF_NAME_MAX_CHARS } from './limits';

/** The `Review` model's states, as readers name them (comments.md "Threads": Review state). */
export const PDF_REVIEW_STATES = [
  'Accepted',
  'Rejected',
  'Cancelled',
  'Completed',
  'None',
] as const;

export type PdfReviewState = (typeof PDF_REVIEW_STATES)[number];

/** (default) States one thread keeps; one more lets the oldest go (comments.md "Limits"). */
export const PDF_THREAD_MAX_STATES = 100;

/** Who gave a state: a person by their adder key and name, or a file by the name it wrote. */
export type PdfStateGiver = {
  readonly name: string;
  readonly key?: string;
  readonly fromFile?: true;
};

/** A state given to a thread: its id, the state, when and by whom. */
export type PdfThreadState = {
  readonly id: string;
  readonly state: PdfReviewState;
  readonly at: number;
  readonly by: PdfStateGiver;
};

const STATES = 'states';
const RESOLVING: ReadonlySet<PdfReviewState> = new Set(['Completed', 'Accepted']);
const STATE_ID = /^[A-Za-z0-9_.:{}/-]{1,96}$/;

const giverOf = (value: unknown): PdfStateGiver | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { name, key, fromFile } = value as Record<string, unknown>;
  if (typeof name !== 'string' || name.length > PDF_NAME_MAX_CHARS) return null;
  if (key !== undefined && typeof key !== 'string') return null;
  if (fromFile !== undefined && fromFile !== true) return null;
  return { name, ...(key === undefined ? {} : { key }), ...(fromFile ? { fromFile } : {}) };
};

const stateOf = (value: unknown): PdfThreadState | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { id, state, at, by } = value as Record<string, unknown>;
  const giver = giverOf(by);
  if (typeof id !== 'string' || !STATE_ID.test(id) || !PdfThreadStates.isState(state)) return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || !giver) return null;
  return { id, state, at, by: giver };
};

const same = (one: PdfThreadState, other: PdfThreadState): boolean =>
  canonical(one) === canonical(other);

export const PdfThreadStates = {
  isState: (value: unknown): value is PdfReviewState =>
    typeof value === 'string' && (PDF_REVIEW_STATES as readonly string[]).includes(value),

  /** A state as given, checked, or null where the value is none (read back from a local copy). */
  of: (value: unknown): PdfThreadState | null => stateOf(value),

  /** Whether a thread given this state is resolved: Completed and Accepted. */
  resolves: (state: PdfReviewState): boolean => RESOLVING.has(state),

  /** A thread's states, oldest first; what is no state is left out. */
  read: (thread: LiveThread): PdfThreadState[] => {
    const list = thread.get(STATES);
    if (!(list instanceof Y.Array)) return [];
    return (list.toArray() as unknown[]).flatMap((value) => stateOf(value) ?? []);
  },

  /** Gives a thread a state: added last, the oldest let go past the cap, resolved as the state says. In the caller's
   *  transaction. */
  give: (thread: LiveThread, given: PdfThreadState): void => {
    let list = thread.get(STATES);
    if (!(list instanceof Y.Array)) {
      list = new Y.Array<unknown>();
      thread.set(STATES, list);
    }
    const states = list as Y.Array<unknown>;
    states.push([{ ...given, by: { ...given.by } }]);
    if (states.length > PDF_THREAD_MAX_STATES)
      states.delete(0, states.length - PDF_THREAD_MAX_STATES);
    thread.set('resolved', PdfThreadStates.resolves(given.state));
  },

  /** The latest state given, or undefined. */
  latest: (states: readonly PdfThreadState[]): PdfThreadState | undefined => states.at(-1),

  /**
   * Whether `after` is `before` with states added under `key`, none a file's, the oldest let go only as one more
   * passes the cap (comments.md "How a thread is kept": the room's judging).
   */
  ownChange: (
    before: readonly PdfThreadState[],
    after: readonly PdfThreadState[],
    key: string,
  ): boolean => {
    if (after.length > PDF_THREAD_MAX_STATES) return false;
    for (let gone = 0; gone <= before.length; gone += 1) {
      const kept = before.slice(gone);
      if (kept.length > after.length || !kept.every((s, at) => same(s, after[at]!))) continue;
      const added = after.slice(kept.length);
      if (gone !== Math.max(0, before.length + added.length - PDF_THREAD_MAX_STATES)) return false;
      return added.every((s) => s.by.key === key && !s.by.fromFile);
    }
    return false;
  },
} as const;
