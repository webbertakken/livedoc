'use client';

// A PDF's comments panel (docs/specs/035-pdf-documents/comments.md "The comments panel"): the shell's right panel
// holding every thread by page and place, each labelled by its anchor, whose and which; a press goes to the thread.
import { OfficePanel } from '@/components/office/OfficePanel';
import { OfficeCommentsPanel } from '@/components/office/review/OfficeCommentsPanel';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import type { OfficePanelsState } from '@/lib/office/useOfficePanels';
import { commentNoteOf } from '@/lib/office/review/office-comments';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { ON_DELETED_CONTENT } from '@/lib/pdf-document/pdf-comment-rows';
import { COMMENTS_PANEL } from '@/lib/pdf-document/pdf-panels';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';

/** How a comment is added, said in the panel when there are none (comments.md "Anchors", (default) copy). */
export const addHint = (): string =>
  `Select some text and press ${currentOfficePlatform().platform === 'mac' ? '⌘⌥M' : 'Ctrl+Alt+M'} to comment.`;

export function PdfCommentsPanel({
  panels,
  threads,
  commenter,
  selfUserId,
}: {
  panels: OfficePanelsState;
  threads: PdfThreadsState;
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
        filters={threads.filters}
        onFilters={threads.setFilters}
        onGo={threads.go}
        onReopen={threads.reopen}
        addHint={addHint()}
        noteOf={commentNoteOf}
        deletedLine={ON_DELETED_CONTENT}
      />
    </OfficePanel>
  );
}
