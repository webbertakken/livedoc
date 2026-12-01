'use client';

// A PDF's comments panel (docs/specs/035-pdf-documents/comments.md "The comments panel"): the shell's right panel
// holding every thread by page and place, each labelled by its anchor, whose and which, the search, Author, Kind, Colour
// and Pages, the sorts and Expand all; a press goes to the thread.
import { OfficePanel } from '@/components/office/OfficePanel';
import { OfficeCommentsPanel } from '@/components/office/review/OfficeCommentsPanel';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import { shortcutTextOf } from '@/lib/office/shortcut-notation';
import type { OfficePanelsState } from '@/lib/office/useOfficePanels';
import { commentNoteOf } from '@/lib/office/review/office-comments';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { ON_DELETED_CONTENT } from '@/lib/pdf-document/pdf-comment-rows';
import { COMMENTS_PANEL } from '@/lib/pdf-document/pdf-panels';
import { CLEAR_COMMENT_FILTERS, PDF_SHORTCUTS } from '@/lib/pdf-document/pdf-shortcuts';
import type { PdfCommentFiltersState } from '@/lib/pdf-document/usePdfCommentFilters';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';

const NO_KEYS = { shown: '', aria: '' };

/** Clear all's keys on this platform (keyboard-shortcuts.md "Selections, marks and comments"). */
export const clearKeys = () =>
  shortcutTextOf(PDF_SHORTCUTS, currentOfficePlatform())(CLEAR_COMMENT_FILTERS) ?? NO_KEYS;

/** How a comment is added, said in the panel when there are none (comments.md "Anchors", (default) copy). */
export const addHint = (): string =>
  `Select some text and press ${currentOfficePlatform().platform === 'mac' ? '⌘⌥M' : 'Ctrl+Alt+M'} to comment.`;

export function PdfCommentsPanel({
  panels,
  threads,
  filters,
  pageCount,
  commenter,
  selfUserId,
}: {
  panels: OfficePanelsState;
  threads: PdfThreadsState;
  filters: PdfCommentFiltersState;
  pageCount: number;
  commenter: OfficeCommenter | null;
  selfUserId: string | null;
}) {
  return (
    <OfficePanel
      spec={COMMENTS_PANEL}
      width={panels.width}
      onWidth={panels.setWidth}
      onWidthDone={panels.saveWidth}
      onClose={() => panels.close('right')}
      focusNonce={panels.focusNonce}
    >
      <OfficeCommentsPanel
        rows={threads.rows}
        groups={[]}
        self={{ key: commenter?.key ?? '', userId: selfUserId }}
        canComment={commenter !== null}
        filters={filters.filters}
        onFilters={filters.setFilters}
        onGo={threads.go}
        onReopen={threads.reopen}
        addHint={addHint()}
        noteOf={commentNoteOf}
        deletedLine={ON_DELETED_CONTENT}
        refine={{
          value: filters.refine,
          onChange: filters.setRefine,
          pageCount,
          clearKeys: clearKeys(),
          onClearAll: filters.clearAll,
        }}
      />
    </OfficePanel>
  );
}
