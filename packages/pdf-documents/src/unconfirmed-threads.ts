// A thread's unconfirmed changes carried onto another state (docs/specs/035-pdf-documents/live-editing-and-storage.md
// "A change carried across a replacement"): the replacement kept the threads whole, so what this browser made since
// is made again comment by comment, never the thread as one value, which would take back others' replies. A comment
// added here is a reply (or begins the thread it began); its words, mentions and reactions changed here are changed
// there; one removed here is removed; each state given here is given there (a copy from before states: whether it is
// resolved, set). Lost where its thread or comment is gone.
import type * as Y from 'yjs';
import type { OfficeComment } from '@livedoc/document';
import { canonical } from './canonical';
import { PdfThreadStates, type PdfThreadState } from './thread-states';
import { PdfThreads } from './threads';

/** A thread as an unconfirmed change holds it: whether resolved, its comments, the first first, and its states (none
 *  in a copy kept before threads held them). */
export type ThreadEntry = {
  readonly resolved: boolean;
  readonly comments: readonly OfficeComment[];
  readonly states?: readonly PdfThreadState[];
};

const same = (one: unknown, other: unknown): boolean => canonical(one) === canonical(other);
const byId = (entry: ThreadEntry | null) => new Map((entry?.comments ?? []).map((c) => [c.id, c]));

/** Whether the value is a thread as `PdfThreads.one` reads it: read back from a local copy, so checked. */
export function isThreadEntry(value: unknown): value is ThreadEntry {
  if (typeof value !== 'object' || value === null) return false;
  const { resolved, comments, states } = value as Record<string, unknown>;
  return (
    typeof resolved === 'boolean' &&
    (states === undefined ||
      (Array.isArray(states) && states.every((s: unknown) => PdfThreadStates.of(s) !== null))) &&
    Array.isArray(comments) &&
    comments.every(
      (c: unknown) =>
        typeof c === 'object' &&
        c !== null &&
        typeof (c as OfficeComment).id === 'string' &&
        typeof (c as OfficeComment).text === 'string' &&
        typeof (c as OfficeComment).at === 'number',
    )
  );
}

/** One reactor's emoji added or taken back here, each made again. */
function reactions(
  doc: Y.Doc,
  mark: string,
  was: OfficeComment,
  now: OfficeComment,
  origin: unknown,
): boolean[] {
  const made: boolean[] = [];
  const emojis = new Set([
    ...Object.keys(was.reactions ?? {}),
    ...Object.keys(now.reactions ?? {}),
  ]);
  for (const emoji of emojis) {
    const before = new Set(was.reactions?.[emoji] ?? []);
    const after = new Set(now.reactions?.[emoji] ?? []);
    for (const key of after)
      if (!before.has(key))
        made.push(PdfThreads.react(doc, mark, now.id, { emoji, key, on: true }, origin));
    for (const key of before)
      if (!after.has(key))
        made.push(PdfThreads.react(doc, mark, now.id, { emoji, key, on: false }, origin));
  }
  return made;
}

/** Makes again on `doc` what `made` holds otherwise than `held`; what came of it. */
export function carryThread(
  doc: Y.Doc,
  mark: string,
  held: ThreadEntry | null,
  made: ThreadEntry | null,
  origin: unknown,
): 'carried' | 'already' | 'lost' {
  const before = byId(held);
  const here = byId(made);
  const there = () => byId(PdfThreads.one(doc, mark));
  const done: boolean[] = [];
  for (const comment of made?.comments ?? []) {
    const was = before.get(comment.id);
    const standing = there();
    if (!was) {
      if (standing.has(comment.id)) continue;
      const begins = standing.size === 0 && made!.comments[0]!.id === comment.id;
      done.push(
        begins
          ? PdfThreads.begin(doc, mark, comment, origin)
          : PdfThreads.reply(doc, mark, comment, origin),
      );
      continue;
    }
    if (same(was, comment)) continue;
    if (!standing.has(comment.id)) {
      done.push(false);
      continue;
    }
    if (was.text !== comment.text || !same(was.mentions, comment.mentions))
      done.push(
        PdfThreads.edit(
          doc,
          mark,
          comment.id,
          {
            text: comment.text,
            at: comment.edited ?? comment.at,
            ...(comment.mentions ? { mentions: comment.mentions } : {}),
          },
          origin,
        ),
      );
    done.push(...reactions(doc, mark, was, comment, origin));
  }
  for (const comment of held?.comments ?? [])
    if (!here.has(comment.id) && there().has(comment.id))
      done.push(PdfThreads.remove(doc, mark, comment.id, origin));
  const heldStates = new Set((held?.states ?? []).map((given) => given.id));
  const given = (made?.states ?? []).filter((state) => !heldStates.has(state.id));
  const standing = new Set((PdfThreads.one(doc, mark)?.states ?? []).map((state) => state.id));
  for (const state of given)
    if (!standing.has(state.id)) done.push(PdfThreads.give(doc, mark, state, origin));
  if (given.length === 0 && held && made && held.resolved !== made.resolved)
    done.push(PdfThreads.resolve(doc, mark, made.resolved, origin));
  if (done.includes(false)) return 'lost';
  return done.length > 0 ? 'carried' : 'already';
}
