// A PDF's comments summary (docs/specs/035-pdf-documents/comments.md "Summary"): the threads by page, each with its
// anchor, state and comments, already worded by whoever asks for it (a time is the asker's own), and the `.txt` written
// from it. The PDF is written from the same summary by `writeCommentsSummary` (engine/summary-pages.ts). Pure.

/** A comment as the summary says it: who and when ("Kim · 12 Nov 2026, 14:02"), then its words. */
export type SummaryComment = { readonly byline: string; readonly words: string };

/** A thread: its mark's kind and anchor ("Highlight on 'quarterly results'"), Open or Resolved, its comments. */
export type SummaryThread = {
  readonly head: string;
  readonly state: string;
  readonly comments: readonly SummaryComment[];
};

/** A page's threads under its heading ("Page 3"), or the threads whose mark is gone. */
export type SummarySection = {
  readonly heading: string;
  readonly threads: readonly SummaryThread[];
};

export type CommentsSummary = {
  /** "Comments on Q3 report". */
  readonly title: string;
  /** "12 comment threads". */
  readonly count: string;
  readonly sections: readonly SummarySection[];
};

/** How far a comment's words are indented in the `.txt`. */
const TEXT_INDENT = '    ';

/** A comment's words line by line, whatever line ends they were written with. */
export const wordLines = (words: string): string[] =>
  words === '' ? [] : words.replace(/\r\n?/g, '\n').split('\n');

/** A thread's head and state as one line. */
export const headLine = (thread: SummaryThread): string => `${thread.head} · ${thread.state}`;

export const CommentsSummary = {
  /** How many threads it holds. */
  threads: (summary: CommentsSummary): number =>
    summary.sections.reduce((sum, section) => sum + section.threads.length, 0),

  /** The `.txt`: UTF-8 text with Unix line ends, ending in one. */
  text: (summary: CommentsSummary): string => {
    const lines = [summary.title, summary.count];
    for (const section of summary.sections) {
      lines.push('', section.heading);
      for (const thread of section.threads) {
        lines.push('', headLine(thread));
        for (const comment of thread.comments) {
          lines.push(comment.byline);
          for (const line of wordLines(comment.words)) lines.push(`${TEXT_INDENT}${line}`);
        }
      }
    }
    return `${lines.join('\n')}\n`;
  },
} as const;
