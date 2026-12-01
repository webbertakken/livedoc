// Whose change to a comment thread is it (docs/specs/034-text-documents/review.md "How a comment is kept";
// docs/specs/035-pdf-documents/comments.md "How a thread is kept"): a room judges a Participant's update to its
// threads by what it changes, never by what its sender says. Their own comments added, edited or deleted, threads
// begun with only their own, any thread resolved or reopened, and their own key added to or taken from a reaction;
// each comment within its length, its mentions' limits and its assignee's. The kind checks its own fields (an anchor).
import { MENTIONS_MAX, sanitizeMentions, type OfficeComment } from '@livedoc/document';
import {
  COMMENT_TEXT_MAX,
  REACTION_EMOJI_MAX,
  REACTIONS_MAX,
  THREAD_COMMENTS_MAX,
  type CommentThreadBody,
} from './comment-threads';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const MENTION_FIELDS = new Set(['userId', 'memberId', 'name', 'handle']);

/** Whether a comment's mentions are none, or at most so many in the shared shape (review.md "Mentions"). */
const mentionsWithin = ({ mentions }: OfficeComment): boolean =>
  mentions === undefined ||
  mentions.length === 0 ||
  (mentions.length <= MENTIONS_MAX &&
    sanitizeMentions(mentions)?.length === mentions.length &&
    mentions.every((m) => Object.keys(m as object).every((field) => MENTION_FIELDS.has(field))));

/** A plain object's fields in the order of their names. */
const fieldsOf = (value: object): string =>
  JSON.stringify(
    Object.keys(value)
      .sort()
      .map((key) => [key, (value as Record<string, unknown>)[key]]),
  );

/** Whether a comment assigns no one, or one of the people it mentions (review.md "Assigning"). */
const assigneeWithin = ({ assignee, mentions }: OfficeComment): boolean =>
  assignee === undefined ||
  (typeof assignee === 'object' &&
    assignee !== null &&
    (mentions ?? []).some((m) => fieldsOf(m as object) === fieldsOf(assignee)));

/** Whether a comment is the sender's own, within its length, its mentions' limits and its assignee's. */
export const ownComment = (comment: OfficeComment, key: string): boolean =>
  comment.author.key === key &&
  comment.text.length <= COMMENT_TEXT_MAX &&
  mentionsWithin(comment) &&
  assigneeWithin(comment);

/** What a comment says, apart from its reactions. */
const said = ({ reactions: _reactions, ...rest }: OfficeComment) => rest;

/** Whether a comment's reactions are within the limits: so many emoji, each so long. */
const reactionsWithin = (comment: OfficeComment): boolean => {
  const emojis = Object.keys(comment.reactions ?? {});
  return emojis.length <= REACTIONS_MAX && emojis.every((e) => e.length <= REACTION_EMOJI_MAX);
};

/** Whether the reactions changed only by the sender's key. */
function ownReactions(before: OfficeComment, after: OfficeComment, key: string): boolean {
  if (!reactionsWithin(after)) return false;
  const emojis = new Set([
    ...Object.keys(before.reactions ?? {}),
    ...Object.keys(after.reactions ?? {}),
  ]);
  for (const emoji of emojis) {
    const was = (before.reactions?.[emoji] ?? []).filter((k) => k !== key);
    const is = (after.reactions?.[emoji] ?? []).filter((k) => k !== key);
    if (!same(was, is)) return false;
  }
  return true;
}

/** Whether a thread's comments changed only as the sender may change them; resolving is anyone's. */
export function ownThreadChange(
  before: CommentThreadBody,
  after: CommentThreadBody,
  key: string,
): boolean {
  if (after.comments.length > THREAD_COMMENTS_MAX) return false;
  if (after.comments[0]!.id !== before.comments[0]!.id) return false;
  const was = new Map(before.comments.map((c) => [c.id, c]));
  const is = new Map(after.comments.map((c) => [c.id, c]));
  for (const [id, comment] of was) {
    const now = is.get(id);
    if (!now) {
      if (comment.author.key !== key) return false;
      continue;
    }
    if (!same(said(comment), said(now))) {
      if (comment.author.key !== key || !ownComment(now, key)) return false;
      if (!same(comment.author, now.author) || comment.at !== now.at) return false;
    }
    if (!ownReactions(comment, now, key)) return false;
  }
  for (const [id, comment] of is)
    if (!was.has(id) && (!ownComment(comment, key) || comment.reactions)) return false;
  return true;
}

/** Whether a thread begun by the sender is theirs: open, within its length, every comment their own, unreacted. */
export const ownThreadStart = (thread: CommentThreadBody, key: string): boolean =>
  !thread.resolved &&
  thread.comments.length <= THREAD_COMMENTS_MAX &&
  thread.comments.every((c) => ownComment(c, key) && !c.reactions);
