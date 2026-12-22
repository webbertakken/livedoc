'use client';

// A PDF's comments panel (docs/specs/035-pdf-documents/comments.md "The comments panel"): the shell's right panel
// holding every thread by page and place, each labelled by its anchor, whose and which, the search, Author, Kind, Colour
// and Pages, the sorts and Expand all; a press goes to the thread. The Redactions list heads it
// (redaction-and-protection.md "A redaction mark").
import { OfficePanel } from '@/components/office/OfficePanel';
import { OfficeCommentsPanel } from '@/components/office/review/OfficeCommentsPanel';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import { shortcutTextOf } from '@/lib/office/shortcut-notation';
import type { OfficePanelsState } from '@/lib/office/useOfficePanels';
import { commentNoteOf } from '@/lib/office/review/office-comments';
import type { OfficeCommenter } from '@/lib/office/review/office-commenter';
import { ON_DELETED_CONTENT } from '@/lib/pdf-document/pdf-comment-rows';
import { COMMENTS_PANEL } from '@/lib/pdf-document/pdf-panel-specs';
import { CLEAR_COMMENT_FILTERS, PDF_SHORTCUTS } from '@/lib/pdf-document/pdf-shortcuts';
import type { PdfCommentFiltersState } from '@/lib/pdf-document/usePdfCommentFilters';
import type { PdfPageChoosing } from '@/lib/pdf-document/usePdfMarkSelection';
import type { PdfReadingState } from '@/lib/pdf-document/usePdfReading';
import type { ReviewState, ReviewThreadRow } from '@/lib/office/review/comment-filters';
import {
  DELETE_ALL,
  deleteAllCopy,
  DOWNLOAD_SUMMARY_PDF_ITEM,
  DOWNLOAD_SUMMARY_TEXT_ITEM,
  EXPORT_COMMENTS_FDF,
  EXPORT_COMMENTS_XFDF,
  IMPORT_COMMENTS,
  PRINT_WITH_COMMENTS,
  RESOLVE_ALL,
  usePdfCommentActions,
  type PdfSummaryOffer,
} from '@/lib/pdf-document/usePdfCommentActions';
import type { SummaryFormat } from '@/lib/pdf-document/usePdfCommentsSummary';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { PdfRedactionsList } from './PdfRedactionsList';
import { useRef, useState } from 'react';
import type * as Y from 'yjs';
import type { CommentsFileFormat, PageInfo } from '@livedoc/pdf-documents';
import type { PdfThreadsState } from '@/lib/pdf-document/usePdfThreads';

const NO_KEYS = { shown: '', aria: '' };

/** Clear all's keys on this platform (keyboard-shortcuts.md "Selections, marks and comments"). */
export const clearKeys = () =>
  shortcutTextOf(PDF_SHORTCUTS, currentOfficePlatform())(CLEAR_COMMENT_FILTERS) ?? NO_KEYS;

/** The Which choices a PDF offers (comments.md "The comments panel"). */
export const PDF_COMMENT_STATES: readonly ReviewState[] = [
  'all',
  'open',
  'resolved',
  'unread',
  'ticked',
  'bare',
];

/** How a comment is added, said in the panel when there are none (comments.md "Anchors", (default) copy). */
export const addHint = (): string =>
  `Select some text and press ${currentOfficePlatform().platform === 'mac' ? '⌘⌥M' : 'Ctrl+Alt+M'} to comment.`;

/** The files Import comments offers to choose (comments.md "Import comments"). */
export const COMMENTS_FILE_ACCEPT = '.xfdf,.fdf,application/vnd.adobe.xfdf,application/vnd.fdf';

export function PdfCommentsPanel({
  panels,
  threads,
  filters,
  reading,
  choosing,
  pages,
  doc,
  commenter,
  selfUserId,
  summary = null,
  onImport = null,
}: {
  panels: OfficePanelsState;
  threads: PdfThreadsState;
  filters: PdfCommentFiltersState;
  /** The reader's read state and ticks: each row's unread and tick (comments.md "Threads"). */
  reading: PdfReadingState;
  /** Chooses a mark: a press on a mark without comments goes to it and chooses it; none for a Viewer. */
  choosing: PdfPageChoosing | null;
  /** The PDF's pages: the range's bound, and where a mark is. */
  pages: readonly PageInfo[];
  /** The live changes the threads are kept in: the menu changes them; none before the PDF is open. */
  doc: Y.Doc | null;
  commenter: OfficeCommenter | null;
  selfUserId: string | null;
  /** What the menu copies out (comments.md "Summary", "Export comments"): what is offered, the listed threads'
   *  summary download, Print with comments, and the listed marks' comments file. */
  summary?: {
    readonly offer: PdfSummaryOffer;
    readonly download: (listed: readonly ReviewThreadRow[], as: SummaryFormat) => void;
    readonly print: () => void;
    readonly exportComments: (
      listed: readonly ReviewThreadRow[],
      format: CommentsFileFormat,
    ) => void;
  } | null;
  /** Import comments (comments.md "Import comments"): reads the file an Editor chooses; none where it is not offered. */
  onImport?: ((file: File) => void) | null;
}) {
  const rows = reading.decorate(threads.rows);
  const actions = usePdfCommentActions(doc, commenter, summary?.offer ?? null, onImport !== null);
  const chooser = useRef<HTMLInputElement>(null);
  // Delete all's threads while it asks first.
  const [asking, setAsking] = useState<readonly ReviewThreadRow[] | null>(null);
  // What Export comments writes: the listed threads, and every mark without comments where nothing narrows the list.
  const exported = (listed: readonly ReviewThreadRow[]) =>
    filters.narrowed ? listed : [...listed, ...rows.filter((row) => row.bare)];
  const choose = (id: string, listed: readonly ReviewThreadRow[]) => {
    if (id === RESOLVE_ALL) actions.resolveAll(listed);
    if (id === DELETE_ALL) setAsking(actions.livedocs(listed));
    if (id === PRINT_WITH_COMMENTS) summary?.print();
    if (id === DOWNLOAD_SUMMARY_PDF_ITEM) summary?.download(listed, 'pdf');
    if (id === DOWNLOAD_SUMMARY_TEXT_ITEM) summary?.download(listed, 'txt');
    if (id === EXPORT_COMMENTS_XFDF) summary?.exportComments(exported(listed), 'xfdf');
    if (id === EXPORT_COMMENTS_FDF) summary?.exportComments(exported(listed), 'fdf');
    if (id === IMPORT_COMMENTS) chooser.current?.click();
  };
  const asked = deleteAllCopy(asking?.length ?? 0);
  // A mark without comments is gone to and chosen; a thread is gone to.
  const go = (id: string) => {
    threads.go(id);
    const mark = rows.find((row) => row.id === id)?.bare ? threads.marks.get(id) : undefined;
    const index = mark ? pages.findIndex((page) => page.name === mark.page) : -1;
    if (mark && index >= 0) choosing?.choose(index, mark.id, false);
  };
  return (
    <OfficePanel
      spec={COMMENTS_PANEL}
      width={panels.width}
      onWidth={panels.setWidth}
      onWidthDone={panels.saveWidth}
      onClose={() => panels.close('right')}
      focusNonce={panels.focusNonce}
    >
      <PdfRedactionsList
        marks={threads.marks}
        pages={pages}
        onGo={(row) => {
          threads.go(row.id);
          choosing?.choose(row.index, row.id, false);
        }}
      />
      <OfficeCommentsPanel
        rows={rows}
        states={PDF_COMMENT_STATES}
        groups={[]}
        self={{ key: commenter?.key ?? '', userId: selfUserId }}
        canComment={commenter !== null}
        filters={filters.filters}
        onFilters={filters.setFilters}
        onGo={go}
        onReopen={threads.reopen}
        addHint={addHint()}
        noteOf={commentNoteOf}
        deletedLine={ON_DELETED_CONTENT}
        refine={{
          value: filters.refine,
          onChange: filters.setRefine,
          pageCount: pages.length,
          clearKeys: clearKeys(),
          onClearAll: filters.clearAll,
        }}
        menu={{
          itemsFor: (listed) => actions.itemsFor(listed, exported(listed).length),
          onChoose: choose,
        }}
      />
      {onImport ? (
        <input
          ref={chooser}
          type="file"
          accept={COMMENTS_FILE_ACCEPT}
          aria-label="Comments file to import"
          className="hidden"
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (chosen) onImport(chosen);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={asking !== null}
        title={asked.title}
        message={asked.message}
        onConfirm={() => {
          if (asking) actions.deleteAll(asking);
          setAsking(null);
        }}
        onCancel={() => setAsking(null)}
      />
    </OfficePanel>
  );
}
