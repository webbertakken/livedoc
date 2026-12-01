// A PDF's comment threads as the file holds them (docs/specs/035-pdf-documents/comments.md "In the file"): each thread
// the engine reads from the file's annotations, on its mark and page, each comment "From the file" and marked where a
// bake of LiveDoc's wrote it; and one list of threads where LiveDoc's and the file's meet on a mark. Pure.
import type { OfficeComment } from '@livedoc/document';
import { byFirstComment } from '@livedoc/live-updates';
import type { PageName } from './page-name';
import type { PdfThread } from './threads';

/** A comment as the file holds it, and whether a bake of LiveDoc's wrote it (its private entry). */
export type FileThreadComment = { readonly comment: OfficeComment; readonly written: boolean };

/** A thread the file holds: its mark's id as the reader names it, the page it is on, its state and comments. */
export type FileThread = {
  readonly mark: string;
  readonly page: PageName;
  readonly resolved: boolean;
  readonly comments: readonly FileThreadComment[];
};

const byFirst = (a: PdfThread, b: PdfThread): number =>
  byFirstComment({ id: a.mark, comments: a.comments }, { id: b.mark, comments: b.comments });

export const PdfFileThreads = {
  /**
   * One list of threads: a mark's in both shows the file's comments, then LiveDoc's, resolved as LiveDoc says, and
   * leaves out what a bake wrote, which LiveDoc's thread holds; a thread only the file holds is all the file's.
   */
  merge: (live: readonly PdfThread[], file: readonly FileThread[]): readonly PdfThread[] => {
    if (file.length === 0) return live;
    const fileBy = new Map(file.map((thread) => [thread.mark, thread]));
    const merged = live.map((thread): PdfThread => {
      const held = fileBy.get(thread.mark);
      if (!held) return thread;
      const own = held.comments.filter((c) => !c.written).map((c) => c.comment);
      return own.length === 0 ? thread : { ...thread, comments: [...own, ...thread.comments] };
    });
    const liveMarks = new Set(live.map((thread) => thread.mark));
    for (const thread of file)
      if (!liveMarks.has(thread.mark) && thread.comments.length > 0)
        merged.push({
          mark: thread.mark,
          resolved: thread.resolved,
          comments: thread.comments.map((c) => c.comment),
        });
    return merged.sort(byFirst);
  },

  /** The page of each thread the file holds, by its mark's id: where the panel lists one whose page is not read. */
  pages: (file: readonly FileThread[]): ReadonlyMap<string, PageName> =>
    new Map(file.map((thread) => [thread.mark, thread.page])),

  /** Whether a comment is the file's: never edited, deleted or reacted to in its card. */
  isFiles: (comment: OfficeComment): boolean => comment.author.fromFile === true,
} as const;
