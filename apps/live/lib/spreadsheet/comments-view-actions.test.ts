import { describe, expect, it, vi } from 'vitest';
import { commentsViewActions } from './comments-view-actions';

// docs/specs/029-sheets/review.md "In the grid" (D802): View › Comments' three items.
function setUp(view: 'minimise' | 'hide', panelOpen: boolean) {
  const calls: string[] = [];
  const actions = commentsViewActions({
    view,
    panelOpen,
    setView: (v) => calls.push(`view:${v}`),
    openPanel: () => calls.push('open'),
    closePanel: () => calls.push('close'),
    commenter: true,
    insertComment: { run: () => calls.push('insert') },
  });
  return { actions, calls };
}

describe('View › Comments', () => {
  it('ticks Minimise while the threads show and the panel is closed', () => {
    const { actions } = setUp('minimise', false);
    expect(actions['minimise-comments']!.checked).toBe(true);
    expect(actions['hide-comments']!.checked).toBe(false);
    expect(actions['show-all-comments']!.checked).toBe(false);
  });

  it('ticks Show All while the panel is open, and Hide while hidden', () => {
    expect(setUp('minimise', true).actions['show-all-comments']!.checked).toBe(true);
    expect(setUp('minimise', true).actions['minimise-comments']!.checked).toBe(false);
    expect(setUp('hide', false).actions['hide-comments']!.checked).toBe(true);
  });

  it('hides and closes the panel; minimises and closes it; shows all by opening it', () => {
    const open = setUp('minimise', true);
    open.actions['hide-comments']!.run();
    open.actions['minimise-comments']!.run();
    const hidden = setUp('hide', false);
    hidden.actions['show-all-comments']!.run();
    expect(open.calls).toEqual(['view:hide', 'close', 'view:minimise', 'close']);
    expect(hidden.calls).toEqual(['view:minimise', 'open']);
  });

  it('shows the threads again when a comment is started while they are hidden', () => {
    const hidden = setUp('hide', false);
    hidden.actions['insert-comment']!.run();
    expect(hidden.calls).toEqual(['view:minimise', 'insert']);
    const shown = setUp('minimise', false);
    shown.actions['insert-comment']!.run();
    expect(shown.calls).toEqual(['insert']);
  });

  it('binds nothing for someone who does not comment', () => {
    expect(
      commentsViewActions({
        view: 'minimise',
        panelOpen: false,
        setView: vi.fn(),
        openPanel: vi.fn(),
        closePanel: vi.fn(),
        commenter: false,
        insertComment: undefined,
      }),
    ).toEqual({});
  });
});
