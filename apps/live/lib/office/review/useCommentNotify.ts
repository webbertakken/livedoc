'use client';

// What follows an added comment on every office kind (docs/specs/034-text-documents/review.md "Mentions",
// "Assigning"; 029-sheets/review.md; 035-pdf-documents/comments.md "Notifications"): those it mentions emailed, and
// once it assigns its thread, the action counted and its assignee emailed. Never on an edit: the caller calls it only
// once a comment is added. `countAssigned` is the kind's own count, its `track` type written where it is declared.
import { useCallback } from 'react';
import type { CommentMention } from '@livedoc/document';

/** The editor's emails a comment asks for; absent where the session has none to send. */
export type CommentNotifySend = {
  readonly onMentioned?: (text: string, mentions: readonly CommentMention[]) => void;
  readonly onAssigned?: (text: string, assignee: CommentMention) => void;
};

/** Tells of a comment just added: its words, whom it mentions, and whom it assigns its thread to. */
export type CommentNotify = (
  text: string,
  mentions: readonly CommentMention[],
  assignee?: CommentMention,
) => void;

export function useCommentNotify(
  { onMentioned, onAssigned }: CommentNotifySend,
  countAssigned: () => void,
): CommentNotify {
  return useCallback(
    (text, mentions, assignee) => {
      if (mentions.length) onMentioned?.(text, mentions);
      if (!assignee) return;
      countAssigned();
      onAssigned?.(text, assignee);
    },
    [onMentioned, onAssigned, countAssigned],
  );
}
