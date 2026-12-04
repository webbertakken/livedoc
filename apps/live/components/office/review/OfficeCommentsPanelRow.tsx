'use client';

// One row of the comments panel (docs/specs/012-collaboration/review-surfaces.md "The comments panel"): one button
// covering it and naming it, then whom its thread is assigned to, its anchor's line, its first comment with its reply
// count (a button opening its replies where the kind turns the refining on), and resolved with Reopen. A PDF's row also
// carries its reader's unread dot and tick (035-pdf-documents/comments.md "Threads"); a mark without comments, its label
// alone.
import type { Comment } from '@livedoc/document';
import { CheckIcon } from '@livedoc/ui';
import { CommentSummary } from '@/components/panels/CommentSummary';
import { assignedLabel } from '@/lib/office/review/assigned-comment';
import { repliesLabel, type ReviewThreadRow } from '@/lib/office/review/comment-filters';
import { TickGlyph, UnreadDot } from './OfficeThreadReading';

const QUOTE_SHOWN = 40;

export const GO = 'data-comment-go';

/** A row's button's name: who began the thread and on what, who made the suggestion, or which mark it is. */
export function goLabel(row: ReviewThreadRow): string {
  if (row.bare) return `Go to ${row.anchorKind ?? 'mark'} ${row.label}`.trimEnd();
  const by = row.comments[0]?.authorName || 'someone';
  if (row.kind === 'suggestion') return `Go to suggestion by ${by}`;
  const quote = row.label.length > QUOTE_SHOWN ? `${row.label.slice(0, QUOTE_SHOWN)}…` : row.label;
  return quote ? `Go to comment by ${by} on “${quote}”` : `Go to comment by ${by}`;
}

export function CommentsPanelRow({
  row,
  selfUserId,
  canComment,
  onGo,
  onReopen,
  noteOf,
  deletedLine,
  replies: shownReplies,
}: {
  row: ReviewThreadRow;
  selfUserId: string | null;
  canComment: boolean;
  onGo: () => void;
  onReopen: () => void;
  noteOf?: (comment: Comment) => string | null;
  deletedLine: string;
  /** Whether its replies show, and the reply count's press, where the kind turns the refining on. */
  replies: { readonly open: boolean; readonly toggle: () => void } | null;
}) {
  const first = row.comments[0];
  const replies = repliesLabel(row.comments.length - 1);
  const repliesId = `${row.id}-replies`;
  return (
    // One button covers the row and names it; Reopen stands above it.
    <li className="relative border-b border-(--office-line) px-3 py-2 last:border-b-0 hover:bg-(--office-hover)">
      <button
        type="button"
        {...{ [GO]: '' }}
        aria-label={goLabel(row)}
        onClick={onGo}
        className="absolute inset-0 cursor-pointer rounded-control outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) focus-visible:ring-inset"
      />
      {row.assignee ? (
        <p className="truncate text-supporting text-slate-700 dark:text-slate-200">
          {assignedLabel(row.assignee, selfUserId)}
        </p>
      ) : null}
      {row.deleted ? (
        <p className="text-supporting text-slate-500 dark:text-slate-400">
          {row.goneLine ?? deletedLine}
        </p>
      ) : null}
      {row.label || row.unread || row.ticked ? (
        <div className="mb-1 flex items-center gap-1 text-supporting text-slate-500 dark:text-slate-400">
          {row.unread ? <UnreadDot /> : null}
          <p className="min-w-0 flex-1 truncate italic">
            {row.bare && row.anchorKind ? `${row.anchorKind} ${row.label}` : row.label}
          </p>
          {row.ticked ? (
            <span className="inline-flex shrink-0 text-(--office-primary)">
              <TickGlyph />
              <span className="sr-only">Ticked</span>
            </span>
          ) : null}
        </div>
      ) : null}
      {first ? (
        <CommentSummary comment={first} note={noteOf?.(first) ?? null}>
          {replies && shownReplies ? (
            <button
              type="button"
              aria-expanded={shownReplies.open}
              aria-controls={shownReplies.open ? repliesId : undefined}
              onClick={shownReplies.toggle}
              className="relative z-10 mt-1 touch-target rounded-control px-1 text-supporting text-(--office-primary) outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--office-focus)"
            >
              {replies}
            </button>
          ) : replies ? (
            <p className="mt-1 text-supporting text-slate-500 dark:text-slate-400">{replies}</p>
          ) : null}
          {shownReplies?.open && row.comments.length > 1 ? (
            // In the first comment's column, so the replies line up under its words.
            <ul id={repliesId} aria-label="Replies" className="mt-2 flex flex-col gap-2">
              {row.comments.slice(1).map((reply) => (
                <li key={reply.id}>
                  <CommentSummary comment={reply} note={noteOf?.(reply) ?? null} />
                </li>
              ))}
            </ul>
          ) : null}
          {row.resolved ? (
            <div className="mt-1 flex items-center gap-2 text-supporting text-slate-600 dark:text-slate-300">
              <CheckIcon size={12} aria-hidden />
              <span>Resolved</span>
              {canComment && !row.onlyInFile ? (
                <button
                  type="button"
                  aria-label={`Reopen comment by ${first.authorName || 'someone'}`}
                  onClick={onReopen}
                  className="relative z-10 touch-target rounded-control px-1 text-(--office-primary) outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--office-focus)"
                >
                  Reopen
                </button>
              ) : null}
            </div>
          ) : null}
        </CommentSummary>
      ) : null}
    </li>
  );
}
