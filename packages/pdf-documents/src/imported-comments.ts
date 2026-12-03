// An import's marks and threads put into the live changes (docs/specs/035-pdf-documents/comments.md "Import comments"):
// one change for everyone, made with the origin given (never a step of anyone's undo). A mark the live changes hold by
// its id is skipped with its thread (the engine leaves out the file's own), so importing one file twice adds nothing;
// each thread is the room's from then on, every comment kept as the file wrote it. Pure.
import type * as Y from 'yjs';
import type { FileThread } from './file-threads';
import { PdfLiveChanges } from './live-changes';
import type { Mark } from './mark';
import { PdfThreads } from './threads';

/** What an import put in: comments counted as readers count them, marks already here, marks past the page's cap. */
export type ImportedCommentsApplied = {
  readonly count: number;
  readonly marks: number;
  readonly threads: number;
  readonly already: number;
  readonly refused: number;
};

export const ImportedComments = {
  /**
   * Adds the marks not here yet and their threads, in one transaction. Counts every mark added and every reply in
   * its thread, as readers count comments.
   */
  apply: (
    doc: Y.Doc,
    imported: { readonly marks: readonly Mark[]; readonly threads: readonly FileThread[] },
    origin: unknown,
  ): ImportedCommentsApplied => {
    let marks = 0;
    let threads = 0;
    let replies = 0;
    let already = 0;
    let refused = 0;
    doc.transact(() => {
      const added = new Set<string>();
      for (const mark of imported.marks) {
        if (added.has(mark.id) || PdfLiveChanges.mark(doc, mark.id)) {
          already += 1;
          continue;
        }
        if (PdfLiveChanges.addMark(doc, mark, origin) !== null) {
          refused += 1;
          continue;
        }
        added.add(mark.id);
        marks += 1;
      }
      for (const thread of imported.threads) {
        const [first, ...rest] = thread.comments.map((c) => c.comment);
        if (!first || !added.has(thread.mark)) continue;
        if (!PdfThreads.begin(doc, thread.mark, first, origin)) continue;
        for (const reply of rest)
          if (PdfThreads.reply(doc, thread.mark, reply, origin)) replies += 1;
        for (const { state } of thread.states) PdfThreads.give(doc, thread.mark, state, origin);
        if (thread.resolved !== PdfThreads.one(doc, thread.mark)?.resolved)
          PdfThreads.resolve(doc, thread.mark, thread.resolved, origin);
        threads += 1;
      }
    }, origin);
    return { count: marks + replies, marks, threads, already, refused };
  },
} as const;
