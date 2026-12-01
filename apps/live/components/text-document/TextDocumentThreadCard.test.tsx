// @vitest-environment jsdom
// docs/specs/034-text-documents/review.md "Threads in the margin": a card's comments, "From the file" under a file's
// author, "Original content deleted" with the quote, Resolve for whoever comments, Edit and Delete on one's own, Delete
// on any for an Editor, nothing for a reader, Reply while selected, and a confirmation before the thread goes.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TextDocumentThread } from '@livedoc/text-documents';
import { OfficeDraftCard } from '@/components/office/review/OfficeThreadCard';
import { cardLabel, TextDocumentThreadCard } from './TextDocumentThreadCard';
import { MentionContext } from '@/components/canvas/collab/comment/MentionContext';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';

const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
const BEN = { key: 'k-ben', name: 'Ben', colour: '#16a34a' };
const thread: TextDocumentThread = {
  id: 't1',
  tab: 't.0',
  start: new Uint8Array(),
  end: new Uint8Array(),
  quote: 'quarterly results',
  resolved: false,
  comments: [
    { id: 'c1', text: 'Is this final?', at: 1, author: ADA },
    { id: 'c2', text: 'Yes.', at: 2, author: BEN },
    {
      id: 'c3',
      text: 'From Word.',
      at: 3,
      author: { name: 'Cy', colour: '#6b7280', fromFile: true },
    },
  ],
};
const as = (who: typeof ADA, mayDeleteAny = false): OfficeCommenter => ({
  ...who,
  mayDeleteAny,
});

function card(
  commenter: OfficeCommenter | null,
  extra: Partial<Parameters<typeof TextDocumentThreadCard>[0]> = {},
) {
  const props = {
    thread,
    deleted: false,
    selected: false,
    commenter,
    onSelect: vi.fn(),
    onReply: vi.fn(),
    onEdit: vi.fn(),
    onRemove: vi.fn(),
    onResolve: vi.fn(),
    onStep: vi.fn(),
    onExit: vi.fn(),
    onReact: vi.fn(),
    names: new Map([['k-ben', 'Ben']]),
    ...extra,
  };
  render(<TextDocumentThreadCard {...props} />);
  return props;
}

const rowOf = (text: string) => screen.getByText(text).closest('li')!;

describe('TextDocumentThreadCard', () => {
  it('names itself by its first author and quote, and marks a file’s comment', () => {
    card(null);
    expect(
      screen.getByRole('group', { name: 'Comment by Ada on “quarterly results”' }),
    ).toBeTruthy();
    expect(within(rowOf('From Word.')).getByText('From the file')).toBeTruthy();
    expect(within(rowOf('Yes.')).queryByText('From the file')).toBeNull();
  });

  it('offers a reader nothing to change', () => {
    card(null);
    expect(
      screen.queryByRole('button', { name: /Resolve|Edit comment|Delete comment/ }),
    ).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('offers Edit and Delete on one’s own comments alone, and Resolve', () => {
    const props = card(as(BEN));
    expect(within(rowOf('Yes.')).getByRole('button', { name: 'Edit comment' })).toBeTruthy();
    expect(
      within(rowOf('Is this final?')).queryByRole('button', { name: 'Edit comment' }),
    ).toBeNull();
    expect(
      within(rowOf('Is this final?')).queryByRole('button', { name: 'Delete comment' }),
    ).toBeNull();
    fireEvent.click(within(rowOf('Yes.')).getByRole('button', { name: 'Delete comment' }));
    expect(props.onRemove).toHaveBeenCalledWith('c2');
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }));
    expect(props.onResolve).toHaveBeenCalledWith(true);
  });

  it('edits a comment in place: Save keeps the new text, Cancel the old', () => {
    const props = card(as(BEN));
    fireEvent.click(within(rowOf('Yes.')).getByRole('button', { name: 'Edit comment' }));
    const field = screen.getByRole('textbox', { name: 'Edit comment' });
    fireEvent.change(field, { target: { value: 'Yes, final.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.onEdit).toHaveBeenCalledWith('c2', 'Yes, final.');
    fireEvent.click(within(rowOf('Yes.')).getByRole('button', { name: 'Edit comment' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Edit comment' }), { key: 'Escape' });
    expect(screen.queryByRole('textbox', { name: 'Edit comment' })).toBeNull();
    expect(props.onEdit).toHaveBeenCalledTimes(1);
  });

  it('lets an Editor delete any comment, asking first when it is the thread’s first', () => {
    const props = card(as(BEN, true));
    fireEvent.click(within(rowOf('From Word.')).getByRole('button', { name: 'Delete comment' }));
    expect(props.onRemove).toHaveBeenCalledWith('c3');
    fireEvent.click(
      within(rowOf('Is this final?')).getByRole('button', { name: 'Delete comment' }),
    );
    expect(props.onRemove).not.toHaveBeenCalledWith('c1');
    expect(screen.getByText('Delete this comment thread?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(props.onRemove).toHaveBeenCalledWith('c1');
  });

  it('selects itself when pressed, and offers Reply once selected', () => {
    const props = card(as(ADA));
    fireEvent.click(screen.getByText('Yes.'));
    expect(props.onSelect).toHaveBeenCalled();
    expect(screen.queryByRole('textbox', { name: 'Add a comment' })).toBeNull();
    cleanup();
    const selected = card(as(ADA), { selected: true });
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    fireEvent.change(field, { target: { value: 'Thanks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(selected.onReply).toHaveBeenCalledWith('Thanks', [], undefined);
    expect(screen.getByRole('group', { current: true })).toBeTruthy();
  });

  it('leads with “Original content deleted” and the quote once the text is gone', () => {
    card(null, { deleted: true });
    expect(screen.getByText('Original content deleted')).toBeTruthy();
    expect(screen.getByText('quarterly results')).toBeTruthy();
  });

  it('names a long quote by its start, and a thread with no quote by its author', () => {
    expect(cardLabel({ ...thread, quote: 'x'.repeat(50) })).toBe(
      `Comment by Ada on “${'x'.repeat(40)}…”`,
    );
    expect(cardLabel({ ...thread, quote: '' })).toBe('Comment by Ada');
    expect(cardLabel({ ...thread, quote: '', comments: [] })).toBe('Comment by someone');
  });
});

// review.md "Reactions": each comment's chips, named by the document's people; toggled by whoever comments.
describe('TextDocumentThreadCard reactions', () => {
  const reacted: TextDocumentThread = {
    ...thread,
    comments: [{ ...thread.comments[0]!, reactions: { '👍': ['k-ada', 'k-ben'] } }],
  };

  it('draws a comment’s reactions and toggles one’s own', () => {
    const props = card(as(ADA), { thread: reacted });
    fireEvent.click(screen.getByRole('button', { name: 'You and Ben reacted with 👍' }));
    expect(props.onReact).toHaveBeenCalledWith('c1', '👍', false);
  });

  it('shows a reader the reactions as text', () => {
    card(null, { thread: reacted });
    expect(screen.getByRole('img', { name: 'Someone and Ben reacted with 👍' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add emoji reaction' })).toBeNull();
  });
});

// review.md "Keys on a selected comment": R, J, K, E and U on the card itself, never in its fields.
describe('TextDocumentThreadCard keys', () => {
  const cardEl = () => screen.getByRole('group', { name: cardLabel(thread) });

  it('replies, steps, resolves and exits from the keyboard', () => {
    const props = card(as(ADA), { selected: true });
    const el = cardEl();
    el.focus();
    fireEvent.keyDown(el, { key: 'j' });
    fireEvent.keyDown(el, { key: 'k' });
    expect(vi.mocked(props.onStep).mock.calls).toEqual([[true], [false]]);
    fireEvent.keyDown(el, { key: 'r' });
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
    fireEvent.keyDown(el, { key: 'u' });
    expect(props.onExit).toHaveBeenCalledOnce();
    fireEvent.keyDown(el, { key: 'e' });
    expect(props.onResolve).toHaveBeenCalledWith(true);
    expect(props.onExit).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(el, { key: 'Escape' });
    expect(props.onExit).toHaveBeenCalledTimes(3);
  });

  it('leaves keys typed in a field, or held with a modifier, alone', () => {
    const props = card(as(ADA), { selected: true });
    const field = screen.getByRole('textbox');
    fireEvent.keyDown(field, { key: 'j' });
    fireEvent.keyDown(cardEl(), { key: 'j', metaKey: true });
    expect(props.onStep).not.toHaveBeenCalled();
  });

  it('gives a reader J, K and U, never R or E', () => {
    const props = card(null, { selected: true });
    const el = cardEl();
    fireEvent.keyDown(el, { key: 'e' });
    fireEvent.keyDown(el, { key: 'r' });
    expect(props.onResolve).not.toHaveBeenCalled();
    fireEvent.keyDown(el, { key: 'j' });
    fireEvent.keyDown(el, { key: 'u' });
    expect(props.onStep).toHaveBeenCalledWith(true);
    expect(props.onExit).toHaveBeenCalledOnce();
  });

  it('can take the focus and says its keys', () => {
    card(as(ADA));
    expect(cardEl().getAttribute('tabindex')).toBe('-1');
    expect(cardEl().getAttribute('aria-keyshortcuts')).toBe('R J K E U');
  });
});

// review.md "Mentions": an @handle the comment names is a chip; another @word is plain.
describe('a comment’s mentions on the card', () => {
  it('draws the handles it names as chips, and another @word plain', () => {
    const priya = { userId: 'u-priya', name: 'Priya Kaur', handle: 'priya-kaur' };
    card(as(ADA), {
      thread: {
        ...thread,
        comments: [
          { id: 'c1', text: 'Ask @priya-kaur and @nobody', at: 1, author: ADA, mentions: [priya] },
        ],
      },
    });
    expect(screen.getByText('@priya-kaur').className).toContain('rounded-control');
    expect(screen.getByText(/and @nobody/).className).not.toContain('rounded-control');
  });
});

// review.md "Assigning": the card leads with whom it is assigned to, its Resolve reads Mark as done, and the reply
// offers to reassign.
describe('an assigned thread’s card', () => {
  const priya = {
    userId: 'u-priya',
    memberId: 'm-priya',
    name: 'Priya Kaur',
    handle: 'priya-kaur',
  };
  const assigned: TextDocumentThread = {
    ...thread,
    comments: [
      {
        id: 'c1',
        text: '@priya-kaur check',
        at: 1,
        author: ADA,
        mentions: [priya],
        assignee: priya,
      },
    ],
  };

  it('leads with the assignee, you for the reader, and offers Mark as done', () => {
    const props = card(as(ADA), { thread: assigned, selfUserId: null });
    expect(screen.getByText('Assigned to Priya Kaur')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    expect(props.onResolve).toHaveBeenCalledWith(true);
    cleanup();
    card(as(ADA), { thread: assigned, selfUserId: 'u-priya' });
    expect(screen.getByText('Assigned to you')).toBeTruthy();
  });

  it('reads Resolve on a thread assigned to no one', () => {
    card(as(ADA));
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeTruthy();
    expect(screen.queryByText(/^Assigned to/)).toBeNull();
  });

  it('sends a reply’s reassignment', () => {
    const sam = { userId: 'u-sam', memberId: 'm-sam', name: 'Sam Lee', handle: 'sam-lee' };
    const onReply = vi.fn();
    render(
      <MentionContext.Provider
        value={{ candidates: [{ ...sam, pending: false }], available: true }}
      >
        <TextDocumentThreadCard
          thread={assigned}
          deleted={false}
          selected
          commenter={as(ADA)}
          selfUserId={null}
          onSelect={vi.fn()}
          onReply={onReply}
          onEdit={vi.fn()}
          onRemove={vi.fn()}
          onResolve={vi.fn()}
          onStep={vi.fn()}
          onExit={vi.fn()}
          onReact={vi.fn()}
          names={new Map()}
        />
      </MentionContext.Provider>,
    );
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    fireEvent.change(field, { target: { value: '@sa', selectionStart: 3, selectionEnd: 3 } });
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reassign to Sam Lee' }));
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(onReply).toHaveBeenCalledWith('@sam-lee', [sam], sam);
  });
});

describe('OfficeDraftCard', () => {
  it('focuses its field, sends with Comment, and drops with Cancel or Escape', async () => {
    const onSend = vi.fn();
    const onCancel = vi.fn();
    render(<OfficeDraftCard commenter={as(ADA)} placed onSend={onSend} onCancel={onCancel} />);
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    await waitFor(() => expect(document.activeElement).toBe(field));
    fireEvent.change(field, { target: { value: 'Check this' } });
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(onSend).toHaveBeenCalledWith('Check this', [], undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  // 035 comments.md "Anchors": a draft opened by a press on a mark leaves the focus where it is, and says when typed.
  it('leaves the focus alone where its host asks, and tells whether its field holds words', async () => {
    const onTyped = vi.fn();
    render(
      <OfficeDraftCard
        commenter={as(ADA)}
        placed
        focusOnPlace={false}
        onTyped={onTyped}
        onSend={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(document.activeElement).not.toBe(field);
    fireEvent.input(field, { target: { value: 'Why?' } });
    expect(onTyped).toHaveBeenLastCalledWith(true);
    fireEvent.input(field, { target: { value: '  ' } });
    expect(onTyped).toHaveBeenLastCalledWith(false);
  });

  // review.md "Mentions": the draft lists the document’s people after @ and sends whom it names.
  it('lists the document’s people after @ and sends the mention', async () => {
    const onSend = vi.fn();
    const priya = {
      userId: 'u-priya',
      memberId: 'm-priya',
      name: 'Priya Kaur',
      handle: 'priya-kaur',
    };
    render(
      <MentionContext.Provider
        value={{ candidates: [{ ...priya, pending: false }], available: true }}
      >
        <OfficeDraftCard commenter={as(ADA)} placed onSend={onSend} onCancel={vi.fn()} />
      </MentionContext.Provider>,
    );
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    fireEvent.change(field, { target: { value: 'Ask +pri', selectionStart: 8, selectionEnd: 8 } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByRole('checkbox', { name: 'Assign to Priya Kaur' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(onSend).toHaveBeenCalledWith('Ask @priya-kaur', [priya], undefined);
  });

  it('waits to take the focus until the margin has placed it (a hidden field takes none)', async () => {
    const props = { commenter: as(ADA), onSend: vi.fn(), onCancel: vi.fn() };
    const { rerender } = render(<OfficeDraftCard {...props} placed={false} />);
    const field = screen.getByRole('textbox', { name: 'Add a comment' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).not.toBe(field);
    rerender(<OfficeDraftCard {...props} placed />);
    await waitFor(() => expect(document.activeElement).toBe(field));
  });
});
