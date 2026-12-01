'use client';

// The comments panel's body (docs/specs/012-collaboration/review-surfaces.md "The comments panel"; for a text document
// docs/specs/034-text-documents/review.md "The comments panel"): whose and which threads, and the kind's own group (a
// document tab) where there is more than one; then each thread the filters let through, its anchor's words, its first
// comment, its replies, and for a resolved one Reopen. A press on a row goes to its thread; Up, Down, Home and End move
// between rows. The kind holds the filters, so they last while the panel closes and opens again. A kind that turns the
// refining on (a PDF) adds the search, the filters by author, kind, colour and place, the sorts and Expand all
// (OfficeCommentsRefine), and each row's reply count opens its replies.
import { useState, type KeyboardEvent } from 'react';
import { CheckIcon } from '@livedoc/ui';
import type { Comment } from '@livedoc/document';
import { OFFICE_PANEL_SELECT } from '@/components/office/OfficePanel';
import { CommentSummary } from '@/components/panels/CommentSummary';
import { assignedLabel } from '@/lib/office/review/assigned-comment';
import {
  countLabel,
  filterRows,
  repliesLabel,
  type ReviewFilters,
  type ReviewSelf,
  type ReviewState,
  type ReviewThreadRow,
  type ReviewWho,
} from '@/lib/office/review/comment-filters';
import {
  authorChoices,
  colourChoices,
  kindChoices,
  refineRows,
  ReviewRefine,
  shownLabel,
  sortRows,
} from '@/lib/office/review/comment-refine';
import { debugLog } from '@/lib/debug-log';
import { OfficeCommentsRefine } from './OfficeCommentsRefine';

/** The refining a kind turns on: its state, its places and Clear all (which the kind owns, with its key). */
export type OfficeCommentsRefining = {
  readonly value: ReviewRefine;
  readonly onChange: (next: ReviewRefine) => void;
  /** How many places there are (a PDF's pages): the range shows where there is more than one. */
  readonly pageCount: number;
  readonly clearKeys: { readonly shown: string; readonly aria: string };
  readonly onClearAll: () => void;
};

const NOTHING_OPEN: ReadonlySet<string> = new Set();

const WHO: readonly (readonly [ReviewWho, string])[] = [
  ['all', 'All comments'],
  ['for-you', 'For you'],
];
const STATE: readonly (readonly [ReviewState, string])[] = [
  ['all', 'All'],
  ['open', 'Open'],
  ['resolved', 'Resolved'],
];
const ALL_GROUPS = '';
const ORIGINAL_DELETED = 'Original content deleted';
const TAB_GROUPS = { which: 'Which tab', all: 'All tabs' } as const;
const QUOTE_SHOWN = 40;

const GO = 'data-comment-go';

/** A row's button's name: who began the thread and on what, or who made the suggestion. */
export function goLabel(row: ReviewThreadRow): string {
  const by = row.comments[0]?.authorName || 'someone';
  if (row.kind === 'suggestion') return `Go to suggestion by ${by}`;
  const quote = row.label.length > QUOTE_SHOWN ? `${row.label.slice(0, QUOTE_SHOWN)}…` : row.label;
  return quote ? `Go to comment by ${by} on “${quote}”` : `Go to comment by ${by}`;
}

export function OfficeCommentsPanel({
  rows,
  groups,
  self,
  canComment,
  filters,
  onFilters,
  onGo,
  onReopen,
  addHint,
  noteOf,
  deletedLine = ORIGINAL_DELETED,
  groupWords = TAB_GROUPS,
  refine,
}: {
  rows: readonly ReviewThreadRow[];
  /** The kind's own filter's choices (document tabs); its list shows only with more than one. */
  groups: readonly { id: string; label: string }[];
  /** Who reads it (their key, their account): For you reads it. */
  self: ReviewSelf;
  /** The session may comment: Reopen and the empty state's hint. */
  canComment: boolean;
  filters: ReviewFilters;
  onFilters: (filters: ReviewFilters) => void;
  onGo: (id: string) => void;
  onReopen: (id: string) => void;
  /** How to add one, said when there are none. */
  addHint: string;
  /** A line under a comment's author ("From the file"). */
  noteOf?: (comment: Comment) => string | null;
  /** What a row whose anchor has gone says: a text document's "Original content deleted", a cell's own. */
  deletedLine?: string;
  /** How the kind's own filter is named: its label and its every-group choice ("All tabs", "All sheets"). */
  groupWords?: { readonly which: string; readonly all: string };
  /** The search, the refining filters, the sorts and Expand all, where the kind turns them on. */
  refine?: OfficeCommentsRefining;
}) {
  // A filter naming a group that went reads as every group.
  const group = groups.some((g) => g.id === filters.group) ? filters.group : null;
  const filtered = filterRows(rows, { ...filters, group }, self);
  const shown = refine ? sortRows(refineRows(filtered, refine.value), refine.value.sort) : filtered;
  // Which rows show their replies: the panel's own, lasting while it is open.
  const [opened, setOpened] = useState<ReadonlySet<string>>(NOTHING_OPEN);
  const withReplies = shown.filter((row) => row.comments.length > 1);
  const allOpen = withReplies.length > 0 && withReplies.every((row) => opened.has(row.id));
  const toggle = (id: string) => {
    const next = new Set(opened);
    if (!next.delete(id)) next.add(id);
    setOpened(next);
  };
  const narrowed =
    filters.who !== 'all' ||
    filters.state !== 'all' ||
    group !== null ||
    (refine !== undefined && ReviewRefine.isNarrowed(refine.value));
  const onRefine = (next: ReviewRefine) => {
    debugLog('[office] comments refine', { ...next, search: next.search.length });
    refine?.onChange(next);
  };
  const change = (next: ReviewFilters) => {
    debugLog('[office] comments filter', { ...next });
    onFilters(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(`[${GO}]`)];
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    if (at < 0) return;
    const to =
      event.key === 'ArrowDown'
        ? Math.min(at + 1, buttons.length - 1)
        : event.key === 'ArrowUp'
          ? Math.max(at - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : null;
    if (to === null) return;
    event.preventDefault();
    buttons[to]!.focus();
  };

  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex gap-2 px-2">
        <select
          aria-label="Whose comments"
          value={filters.who}
          onChange={(e) => change({ ...filters, who: e.target.value as ReviewWho })}
          className={OFFICE_PANEL_SELECT}
        >
          {WHO.map(([value, words]) => (
            <option key={value} value={value}>
              {words}
            </option>
          ))}
        </select>
        <select
          aria-label="Which comments"
          value={filters.state}
          onChange={(e) => change({ ...filters, state: e.target.value as ReviewState })}
          className={OFFICE_PANEL_SELECT}
        >
          {STATE.map(([value, words]) => (
            <option key={value} value={value}>
              {words}
            </option>
          ))}
        </select>
      </div>
      {groups.length > 1 ? (
        <div className="px-2">
          <select
            aria-label={groupWords.which}
            value={group ?? ALL_GROUPS}
            onChange={(e) =>
              change({ ...filters, group: e.target.value === ALL_GROUPS ? null : e.target.value })
            }
            className={OFFICE_PANEL_SELECT}
          >
            <option value={ALL_GROUPS}>{groupWords.all}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {refine ? (
        <OfficeCommentsRefine
          refine={refine.value}
          onRefine={onRefine}
          authors={authorChoices(rows)}
          kinds={kindChoices(rows)}
          colours={colourChoices(rows)}
          pageCount={refine.pageCount}
          count={narrowed ? shownLabel(shown.length, rows.length) : null}
          clearKeys={refine.clearKeys}
          onClearAll={refine.onClearAll}
          expand={
            withReplies.length > 0
              ? {
                  allOpen,
                  toggle: () =>
                    setOpened(allOpen ? NOTHING_OPEN : new Set(withReplies.map((row) => row.id))),
                }
              : null
          }
        />
      ) : null}
      <p role="status" className="sr-only">
        {countLabel(shown.length)}
      </p>
      {shown.length === 0 ? (
        <div className="px-3 py-6 text-center text-body text-slate-600 dark:text-slate-300">
          <p>{rows.length === 0 ? 'No comments yet' : 'No comments match'}</p>
          {rows.length === 0 && canComment ? (
            <p className="mt-1 text-supporting text-slate-500 dark:text-slate-400">{addHint}</p>
          ) : null}
        </div>
      ) : (
        <ul aria-label="Threads" onKeyDown={onKeyDown}>
          {shown.map((row) => (
            <CommentsPanelRow
              key={row.id}
              row={row}
              canComment={canComment}
              onGo={() => onGo(row.id)}
              onReopen={() => onReopen(row.id)}
              selfUserId={self.userId}
              noteOf={noteOf}
              deletedLine={deletedLine}
              replies={refine ? { open: opened.has(row.id), toggle: () => toggle(row.id) } : null}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function CommentsPanelRow({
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
        <p className="text-supporting text-slate-500 dark:text-slate-400">{deletedLine}</p>
      ) : null}
      {row.label ? (
        <p className="mb-1 truncate text-supporting text-slate-500 italic dark:text-slate-400">
          {row.label}
        </p>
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
