// View › Comments (docs/specs/029-sheets/review.md "In the grid", D802): Hide, Minimise and Show All Comments, bound
// for someone who comments. Hide and Minimise are the person's view of the threads, each closing the Comments panel;
// Show All opens it, ticked while it is open; starting a comment while the threads are hidden shows them again.
import type { OfficeAction, OfficeActions } from '@/lib/office/office-catalogue';
import type { CommentsView } from '@/components/sheets/comments-view-pref';
import { INSERT_COMMENT } from './sheet-comments';

export function commentsViewActions({
  view,
  panelOpen,
  setView,
  openPanel,
  closePanel,
  commenter,
  insertComment,
}: {
  view: CommentsView;
  /** Whether the Comments panel is open. */
  panelOpen: boolean;
  setView: (view: CommentsView) => void;
  openPanel: () => void;
  closePanel: () => void;
  /** Whether the session comments here (a synced spreadsheet, an Editor or a Participant). */
  commenter: boolean;
  /** Insert › Comment as the grid binds it. */
  insertComment: OfficeAction | undefined;
}): OfficeActions {
  if (!commenter) return {};
  const choose = (next: CommentsView) => () => {
    setView(next);
    if (panelOpen) closePanel();
  };
  return {
    'hide-comments': { run: choose('hide'), checked: view === 'hide' },
    'minimise-comments': { run: choose('minimise'), checked: view === 'minimise' && !panelOpen },
    'show-all-comments': {
      run: () => {
        if (view !== 'minimise') setView('minimise');
        openPanel();
      },
      checked: panelOpen,
    },
    ...(insertComment
      ? {
          [INSERT_COMMENT]: {
            ...insertComment,
            run: () => {
              if (view === 'hide') setView('minimise');
              insertComment.run();
            },
          },
        }
      : {}),
  };
}
