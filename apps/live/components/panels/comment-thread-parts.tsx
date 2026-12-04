'use client';

// The parts of a comment thread every surface draws the same way (docs/specs/008-canvas/canvas-and-palette.md
// "Comments", "On Plan cards"): the list of comments, the composer with @-mentions, and the Resolve / Reopen
// control. The canvas's comment popover and a Plan card's item panel both compose them; the panel draws them
// `comfortable` (a feed: larger text, the composer beside your own avatar), the popover `compact`.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useAutoHeight } from '@/hooks/ui/useAutoHeight';
import { COMMENT_TEXT_MAX } from '@livedoc/api-schema';
import {
  Button,
  CheckIcon,
  IDENTITY_FILL,
  PencilIcon,
  TrashIcon,
  Tooltip,
  identityVars,
} from '@livedoc/ui';
import type { Comment, CommentMention, CommentThread } from '@livedoc/document';
import { MentionMenu } from '@/components/primitives/MentionMenu';
import { CommentAssignBox } from './CommentAssignBox';
import { MentionText } from '@/components/primitives/MentionText';
import { useMentionAutocomplete } from '@/hooks/ui/useMentionAutocomplete';
import { useMentionScope } from '@/components/canvas/collab/comment/MentionContext';
import { initialsOf } from '@/lib/identity';
import { AuthorDisc } from '@/components/primitives/AuthorDisc';
import { formatRelativeTimeCompact, hasKnownTime, useRelativeNow } from '@/lib/relative-time';
import { useLatest } from '@/hooks/ui/useLatest';
import type { ReactionChip } from '@/lib/office/review/comment-reactions';
import { CommentReactions } from './CommentReactions';

type CommentDensity = 'compact' | 'comfortable';

// The tallest the composer grows before it scrolls, in px (about eight lines).
const COMPOSER_MAX_PX = 160;
const COMPOSER_MAX = { px: COMPOSER_MAX_PX };

// The send shortcut as this platform names it: ⌘ on Apple devices, Ctrl elsewhere.
function sendShortcutLabel(): string {
  const platform =
    typeof navigator === 'undefined'
      ? ''
      : ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
          ?.platform ?? navigator.platform);
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘ Enter to send' : 'Ctrl Enter to send';
}

// Anyone who may comment may resolve and reopen (docs/specs/024-agents/agent-presence.md "Comments"). Open: a quiet
// **Resolve** button. Resolved: a green **Resolved** badge with a **Reopen** button beside it.
export function CommentResolveToggle({
  resolved,
  onResolve,
  onUnresolve,
  resolveLabel = 'Resolve',
}: {
  resolved: boolean;
  onResolve: () => void;
  onUnresolve: () => void;
  // What resolving reads as: "Mark as done" on an assigned comment (review.md "Assigning").
  resolveLabel?: string;
}) {
  if (!resolved)
    return (
      <button
        type="button"
        onClick={onResolve}
        className="inline-flex min-h-row cursor-pointer items-center gap-1 rounded-control px-2 text-body text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <CheckIcon size={12} />
        {resolveLabel}
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-flex h-chip items-center gap-1 rounded-full bg-emerald-100 px-2 text-supporting text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
        <CheckIcon size={11} />
        Resolved
      </span>
      <button
        type="button"
        onClick={onUnresolve}
        className="min-h-row cursor-pointer rounded-control px-2 text-body text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        Reopen
      </button>
    </span>
  );
}

// The comments, oldest first. Editors delete any comment; a read-only session only its own (server-enforced too:
// other comments' author ids are redacted to undefined for it, so the match naturally fails).
export function CommentThreadList({
  thread,
  readOnly,
  selfId,
  onDeleteComment,
  density = 'compact',
  className = 'max-h-72 overflow-y-auto px-3 py-1',
  canComment = true,
  onEditComment,
  noteOf,
  reactionsOf,
  onReact,
  keptAsWritten,
}: {
  thread: CommentThread | undefined;
  readOnly: boolean;
  // Whether this session may write a comment: only then is it invited to start the conversation (a Viewer only
  // looks, docs/specs/013-workspace/share-roles.md).
  canComment?: boolean;
  selfId: string;
  onDeleteComment: (commentId: string) => void;
  density?: CommentDensity;
  className?: string;
  // Edits a comment's text: offered on this session's own comments alone (a text document's threads, review.md).
  onEditComment?: (commentId: string, text: string) => void;
  // A line under a comment's author ("From the file" for a file's comment, review.md "How a comment is kept").
  noteOf?: (comment: Comment) => string | null;
  // Each comment's reactions as chips (a text document's threads, review.md "Reactions"); none: not drawn.
  reactionsOf?: (comment: Comment) => readonly ReactionChip[];
  // Adds or takes back this session's reaction; absent: the chips are text.
  onReact?: (commentId: string, emoji: string, on: boolean) => void;
  // A comment kept as its file wrote it (a PDF's, comments.md "In the file"): never deleted, edited or reacted to.
  keptAsWritten?: (comment: Comment) => boolean;
}) {
  const resolved = thread?.resolved ?? false;
  const comments = thread?.comments ?? [];
  if (comments.length === 0)
    return (
      <p
        className={`${density === 'comfortable' ? 'py-1' : 'px-3 py-3'} text-body text-slate-500 dark:text-slate-400`}
      >
        {canComment ? 'No comments yet. Start the conversation.' : 'No comments yet.'}
      </p>
    );
  return (
    <ul className={className}>
      {comments.map((c) => {
        const kept = keptAsWritten?.(c) === true;
        return (
          <CommentRow
            key={c.id}
            comment={c}
            resolved={resolved}
            density={density}
            onDelete={
              !kept && (!readOnly || (c.authorId !== undefined && c.authorId === selfId))
                ? () => onDeleteComment(c.id)
                : undefined
            }
            onEdit={
              !kept && onEditComment && selfId && c.authorId === selfId
                ? (text) => onEditComment(c.id, text)
                : undefined
            }
            note={noteOf?.(c) ?? null}
            reactions={
              reactionsOf && !kept ? (
                <CommentReactions
                  chips={reactionsOf(c)}
                  onReact={
                    onReact && !resolved ? (emoji, on) => onReact(c.id, emoji, on) : undefined
                  }
                />
              ) : null
            }
          />
        );
      })}
    </ul>
  );
}

// The composer: a textarea with @-mentions (docs/specs/012-collaboration/comment-mentions.md) that grows with its
// text, and a Comment button that waits for some; Cmd/Ctrl+Enter sends (the hint shows while it has focus), Enter
// alone keeps newline support. `self` draws your own avatar beside it (the item panel's feed).
export function CommentComposer({
  onAddComment,
  fieldRef,
  density = 'compact',
  self,
  className,
  assign,
  onDraftChange,
}: {
  // `assignee`: the person the writer ticked "Assign to" for (review.md "Assigning"), with `assign` alone.
  onAddComment: (text: string, mentions: CommentMention[], assignee?: CommentMention) => void;
  // Lets the host focus the field (the popover does, once placed, on desktop).
  fieldRef?: RefObject<HTMLTextAreaElement | null>;
  density?: CommentDensity;
  self?: { name: string; color: string } | null;
  className?: string;
  // The kind's offer to assign the thread to the last person the text mentions: its label, or null for none.
  assign?: (mention: CommentMention) => string | null;
  // The text being written, as it changes (a Plan card keeps it if the card is deleted meanwhile).
  onDraftChange?: (draft: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const draftChanged = useLatest(onDraftChange);
  useEffect(() => draftChanged.current?.(draft), [draft, draftChanged]);
  const [focused, setFocused] = useState(false);
  const ownRef = useRef<HTMLTextAreaElement>(null);
  const ref = fieldRef ?? ownRef;
  const mentionScope = useMentionScope();
  const mention = useMentionAutocomplete({
    value: draft,
    setValue: setDraft,
    scope: mentionScope,
    fieldRef: ref,
  });
  const comfortable = density === 'comfortable';
  // Grows with its text up to COMPOSER_MAX_PX, then scrolls (useAutoHeight).
  useAutoHeight(ref, draft, COMPOSER_MAX);
  // The assign offer: the last person the text still mentions, when the kind offers them; ticked by their handle.
  const [ticked, setTicked] = useState<string | null>(null);
  const offered = assign ? mention.held(draft.trim()).at(-1) : undefined;
  const offer = offered && assign ? assign(offered) : null;
  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    const assignee = offer && offered && ticked === offered.handle ? offered : undefined;
    onAddComment(text, mention.take(text), assignee);
    setDraft('');
    setTicked(null);
    // The Comment button disables itself once the field is empty: the keys stay in the field, never lost to the page.
    ref.current?.focus();
  };
  return (
    <footer
      className={
        className ??
        (comfortable
          ? 'relative flex gap-2 pt-1'
          : 'relative border-t border-slate-100 p-2 dark:border-slate-800')
      }
    >
      {mention.open ? (
        <MentionMenu
          items={mention.items}
          highlight={mention.highlight}
          hint={mention.hint}
          onPick={mention.pick}
        />
      ) : null}
      {self ? (
        <span
          aria-hidden
          style={identityVars(self.color)}
          className={`mt-1 flex size-row shrink-0 items-center justify-center rounded-full text-glyph text-white ${IDENTITY_FILL}`}
        >
          <span className="text-optical-centre">{initialsOf(self.name)}</span>
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <textarea
          ref={ref}
          spellCheck
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            mention.onType(e);
          }}
          {...mention.bind}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            // The @-mention list, while open, owns Enter / Tab / arrows / Esc.
            if (mention.onKeyDown(e)) return;
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Add a comment…"
          aria-label="Add a comment"
          rows={comfortable ? 1 : 2}
          style={{ maxHeight: COMPOSER_MAX_PX }}
          className={`block w-full resize-none rounded-control border border-slate-200 bg-white text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30 motion-reduce:transition-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 ${
            comfortable ? 'px-3 py-2 text-body' : 'px-2 py-1.5 text-body'
          }`}
        />
        {offer && offered ? (
          <CommentAssignBox
            label={offer}
            checked={ticked === offered.handle}
            onChange={(on) => setTicked(on ? offered.handle : null)}
          />
        ) : null}
        <div className="mt-1.5 flex min-h-chip items-center justify-between gap-2">
          {/* A key combination, so only where there is a keyboard to press it: a touch screen sends with Comment. */}
          <p
            className="text-supporting text-slate-500 pointer-coarse:invisible dark:text-slate-400"
            aria-live="polite"
          >
            {focused ? sendShortcutLabel() : ''}
          </p>
          <Button size="xs" onClick={submit} disabled={!draft.trim()}>
            Comment
          </Button>
        </div>
      </div>
    </footer>
  );
}

function CommentRow({
  comment,
  resolved,
  density,
  onDelete,
  onEdit,
  note,
  reactions = null,
}: {
  comment: Comment;
  resolved: boolean;
  density: CommentDensity;
  // Undefined when this session may not delete it, so the row never renders a delete affordance.
  onDelete?: () => void;
  // Undefined when this session may not edit it.
  onEdit?: (text: string) => void;
  note: string | null;
  // Its reactions, drawn under its text.
  reactions?: ReactNode;
}) {
  const now = useRelativeNow();
  const [editing, setEditing] = useState<string | null>(null);
  const comfortable = density === 'comfortable';
  const when = new Date(comment.createdAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (
    <li
      className={`group flex ${comfortable ? 'gap-2 py-2.5' : 'gap-2 py-2'} ${resolved ? 'opacity-60' : ''}`}
    >
      <span className="mt-0.5 inline-flex">
        <AuthorDisc
          commentId={comment.id}
          authorId={comment.authorId}
          size={comfortable ? 28 : 24}
          as="div"
          aria-hidden
          style={identityVars(comment.authorColor)}
          className={`text-glyph text-white ${IDENTITY_FILL}`}
        >
          {initialsOf(comment.authorName)}
        </AuthorDisc>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1 text-body">
          <span className="truncate text-slate-900 dark:text-slate-50">{comment.authorName}</span>
          {hasKnownTime(comment.createdAt) ? (
            <Tooltip label={when}>
              <time
                dateTime={new Date(comment.createdAt).toISOString()}
                aria-label={when}
                tabIndex={0}
                className="shrink-0 text-supporting text-slate-500 outline-none focus-visible:underline dark:text-slate-400"
              >
                {formatRelativeTimeCompact(now - comment.createdAt)}
              </time>
            </Tooltip>
          ) : null}
        </div>
        {note ? <p className="text-supporting text-slate-500 dark:text-slate-400">{note}</p> : null}
        {editing !== null && onEdit ? (
          <CommentEditField
            text={editing}
            onChange={setEditing}
            onCancel={() => setEditing(null)}
            onSave={() => {
              const text = editing.trim();
              if (text && text !== comment.text) onEdit(text);
              setEditing(null);
            }}
          />
        ) : (
          <p
            className={`mt-0.5 whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200 ${'text-body'}`}
          >
            <MentionText
              text={comment.text}
              mentions={comment.mentions}
              chipClassName="bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
            />
          </p>
        )}
        {editing === null ? reactions : null}
      </div>
      {!resolved && onEdit && editing === null ? (
        <Tooltip label="Edit comment">
          <button
            type="button"
            aria-label="Edit comment"
            onClick={() => setEditing(comment.text)}
            className={ROW_ACTION}
          >
            <PencilIcon size={12} />
          </button>
        </Tooltip>
      ) : null}
      {!resolved && onDelete ? (
        <Tooltip label="Delete comment">
          <button
            type="button"
            aria-label="Delete comment"
            onClick={onDelete}
            className={ROW_ACTION}
          >
            <TrashIcon size={12} />
          </button>
        </Tooltip>
      ) : null}
    </li>
  );
}

// A row's hover action: quiet until the row is hovered or the button focused; always shown where nothing hovers.
const ROW_ACTION =
  'flex size-chip shrink-0 cursor-pointer items-center justify-center self-start rounded-control text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:opacity-100 group-hover:opacity-100 motion-reduce:transition-none dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white [@media(hover:none)]:opacity-100';

// A comment's text being edited: Save (or Cmd/Ctrl+Enter) keeps it, Cancel (or Escape) leaves it as it was.
function CommentEditField({
  text,
  onChange,
  onSave,
  onCancel,
}: {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useAutoHeight(ref, text, COMPOSER_MAX);
  // The field opens where the person pressed Edit, ready to type.
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="mt-1">
      <textarea
        ref={ref}
        spellCheck
        value={text}
        maxLength={COMMENT_TEXT_MAX}
        aria-label="Edit comment"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            onSave();
          }
        }}
        rows={2}
        style={{ maxHeight: COMPOSER_MAX_PX }}
        className="block w-full resize-none rounded-control border border-slate-200 bg-white px-2 py-1.5 text-body text-slate-800 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-400/30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
      />
      <div className="mt-1.5 flex justify-end gap-2">
        <Button size="xs" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="xs" onClick={onSave} disabled={!text.trim()}>
          Save
        </Button>
      </div>
    </div>
  );
}
