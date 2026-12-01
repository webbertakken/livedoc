// @vitest-environment jsdom
// docs/specs/034-text-documents/review.md "Mentions", "Assigning"; 029-sheets/review.md "Mentions, assignees and the
// Inbox"; 035-pdf-documents/comments.md "Notifications": once a comment is added, those it mentions are emailed; once
// it assigns its thread, the action is counted and its assignee emailed.
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCommentNotify } from './useCommentNotify';

const sam = { userId: 'u-sam', memberId: 'm-sam', name: 'Sam Lee', handle: 'sam-lee' };

function notifier() {
  const onMentioned = vi.fn();
  const onAssigned = vi.fn();
  const countAssigned = vi.fn();
  const { result } = renderHook(() => useCommentNotify({ onMentioned, onAssigned }, countAssigned));
  return { notify: result.current, onMentioned, onAssigned, countAssigned };
}

describe('useCommentNotify', () => {
  it('emails those a comment mentions, and nothing more when it assigns nobody', () => {
    const { notify, onMentioned, onAssigned, countAssigned } = notifier();
    notify('@sam-lee look', [sam]);
    expect(onMentioned).toHaveBeenCalledWith('@sam-lee look', [sam]);
    expect(onAssigned).not.toHaveBeenCalled();
    expect(countAssigned).not.toHaveBeenCalled();
  });

  it('counts an assignment and emails its assignee', () => {
    const { notify, onMentioned, onAssigned, countAssigned } = notifier();
    notify('Check the totals', [sam], sam);
    expect(onMentioned).toHaveBeenCalledOnce();
    expect(countAssigned).toHaveBeenCalledOnce();
    expect(onAssigned).toHaveBeenCalledWith('Check the totals', sam);
  });

  it('emails nobody for a comment that mentions no one', () => {
    const { notify, onMentioned, onAssigned } = notifier();
    notify('Plain words', []);
    expect(onMentioned).not.toHaveBeenCalled();
    expect(onAssigned).not.toHaveBeenCalled();
  });

  it('counts an assignment where the session cannot email', () => {
    const countAssigned = vi.fn();
    const { result } = renderHook(() => useCommentNotify({}, countAssigned));
    result.current('Check', [sam], sam);
    expect(countAssigned).toHaveBeenCalledOnce();
  });
});
