// A PDF's comment threads as the file holds them (docs/specs/035-pdf-documents/comments.md "In the file"): each thread
// the engine reads from the file's annotations, on its mark and page, each comment "From the file" and marked where a
// bake of LiveDoc's wrote it; and one list of threads where LiveDoc's and the file's meet on a mark. Pure.
import type { OfficeComment } from '@livedoc/document';
import { byFirstComment } from '@livedoc/live-updates';
import type { PageName } from './page-name';
import type { PdfThreadState } from './thread-states';
import type { PdfThread } from './threads';

/** A comment as the file holds it, and whether a bake of LiveDoc's wrote it (its private entry). */
export type FileThreadComment = { readonly comment: OfficeComment; readonly written: boolean };

/** A state as the file holds it, and whether a bake of LiveDoc's wrote it (its private entry). */
export type FileThreadState = { readonly state: PdfThreadState; readonly written: boolean };

/** A thread the file holds: its mark's id as the reader names it, the page it is on, whether resolved, its comments
 *  and its states, oldest first. */
export type FileThread = {
  readonly mark: string;
  readonly page: PageName;
  readonly resolved: boolean;
  readonly comments: readonly FileThreadComment[];
  readonly states: readonly FileThreadState[];
};

/** States by time, those at one time in the order given. */
const byTime = (states: readonly PdfThreadState[]): PdfThreadState[] =>
  states
    .map((state, at) => ({ state, at }))
    .sort((a, b) => a.state.at - b.state.at || a.at - b.at)
    .map((s) => s.state);

const byFirst = (a: PdfThread, b: PdfThread): number =>
  byFirstComment({ id: a.mark, comments: a.comments }, { id: b.mark, comments: b.comments });

export const PdfFileThreads = {
  /**
   * One list of threads: a mark's in both shows the file's comments, then LiveDoc's, resolved as LiveDoc says, its
   * states the file's and LiveDoc's by time, and leaves out what a bake wrote, which LiveDoc's thread holds; a thread
   * only the file holds is all the file's.
   */
  merge: (live: readonly PdfThread[], file: readonly FileThread[]): readonly PdfThread[] => {
    if (file.length === 0) return live;
    const fileBy = new Map(file.map((thread) => [thread.mark, thread]));
    const merged = live.map((thread): PdfThread => {
      const held = fileBy.get(thread.mark);
      if (!held) return thread;
      const own = held.comments.filter((c) => !c.written).map((c) => c.comment);
      const ownStates = held.states.filter((s) => !s.written).map((s) => s.state);
      if (own.length === 0 && ownStates.length === 0) return thread;
      return {
        ...thread,
        comments: [...own, ...thread.comments],
        states: ownStates.length === 0 ? thread.states : byTime([...ownStates, ...thread.states]),
      };
    });
    const liveMarks = new Set(live.map((thread) => thread.mark));
    for (const thread of file)
      if (!liveMarks.has(thread.mark) && thread.comments.length > 0)
        merged.push({
          mark: thread.mark,
          resolved: thread.resolved,
          comments: thread.comments.map((c) => c.comment),
          states: thread.states.map((s) => s.state),
        });
    return merged.sort(byFirst);
  },

  /** The page of each thread the file holds, by its mark's id: where the panel lists one whose page is not read. */
  pages: (file: readonly FileThread[]): ReadonlyMap<string, PageName> =>
    new Map(file.map((thread) => [thread.mark, thread.page])),

  /** Whether a comment is the file's: never edited, deleted or reacted to in its card. */
  isFiles: (comment: OfficeComment): boolean => comment.author.fromFile === true,
} as const;
