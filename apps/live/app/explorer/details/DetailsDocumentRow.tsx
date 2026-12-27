'use client';

import Link from 'next/link';
import { useCallback, useRef } from 'react';
import { useRowPreview } from '@livedoc/ui';
import type { DocumentEntryProps } from '@/app/explorer/explorer-view-props';
import { DocumentThumbnail } from '@/components/panels/DocumentThumbnail';
import { documentGlyphOf } from '@/lib/document-glyph';
import { EllipsisTriggerButton } from '@/components/primitives/EllipsisTriggerButton';
import { InlineRenameInput } from '@/components/primitives/InlineRenameInput';
import { ThisBrowserPill } from '@/components/primitives/ThisBrowserPill';
import { GeneratedPill, isGenerated } from '@/components/primitives/GeneratedPill';
import { PdfFactPills } from '@/components/primitives/PdfFactPills';
import { useRowMenu } from '@/components/primitives/useRowMenu';
import { isInThisBrowser, readerAccessOf } from '@/lib/document-space';
import {
  DocumentEntryMenu,
  documentDragProps,
  documentEntryAttributes,
  hrefForDocument,
  SELECTED_ROW,
} from '../document-row-shared';
import { entrySelectionHandlers, SelectionCheckbox } from '../entry-selection';
import { FavouriteMarker, FolderChip } from '../document-badges';
import type { PaneDocument } from '../views';
import {
  AccessCell,
  CommentsCell,
  DateCell,
  NOT_COUNTED,
  NoValue,
  SHOWN_FROM_CLASS,
  TypeCell,
  CELL_CLASS,
} from './details-cells';
import { formatSize } from './details-format';
import { useSnapshotPrefetch } from './useSnapshotPrefetch';
import { DocumentRowTags } from '@/components/tags/DocumentRowTags';
import { HighlightedTitle } from '@/app/explorer/lens/TitleHighlight';

/** The hover card's width, in CSS px. */
const PREVIEW_WIDE_PX = 320;

// One document in the Details view (docs/specs/013-workspace/explorer-details-view.md): its columns,
// the preview on a resting hover over the row, the drag source, and the `⋯` menu shown on hover.
export function DetailsDocumentRow(props: DocumentEntryProps) {
  const {
    document: doc,
    ownerId,
    renaming,
    onCommitRename,
    onCancelRename,
    favourite,
    folderChip,
    selected = false,
    selection,
  } = props;
  const menu = useRowMenu({ disabled: renaming });
  const rowRef = useRef<HTMLTableRowElement>(null);
  const local = isInThisBrowser(doc);
  const href = hrefForDocument(doc);
  const shareCode = doc.shared?.shareCode ?? null;
  // Preloaded: the row asks for its snapshot as it nears the viewport, so the preview paints at once.
  useSnapshotPrefetch(
    rowRef,
    ownerId && !local && !doc.empty
      ? { ownerId, documentId: doc.id, version: doc.savedAt, shareCode }
      : null,
    PREVIEW_WIDE_PX,
  );

  // The whole row is the preview's trigger (the spec's "resting the pointer on a document row");
  // only the name link's keyboard focus opens it, not the row's other controls.
  const preview = useRowPreview(<DocumentPreview doc={doc} ownerId={ownerId} />);
  const { rowRef: attachPreview } = preview;
  const attachRow = useCallback(
    (el: HTMLTableRowElement | null) => {
      rowRef.current = el;
      attachPreview(el);
    },
    [attachPreview],
  );

  const stats = doc.stats;
  return (
    <tr
      ref={attachRow}
      className={`group h-row transition hover:bg-slate-50 pointer-coarse:h-11 dark:hover:bg-slate-700/60${selected ? ` ${SELECTED_ROW}` : ''}`}
      {...documentEntryAttributes(doc.id, selected)}
      {...entrySelectionHandlers(selection)}
      onContextMenu={menu.onContextMenu}
      {...(renaming ? {} : preview.rowProps)}
      {...documentDragProps(doc, renaming, selection?.together)}
    >
      <td className={`${CELL_CLASS} max-w-0`}>
        <span className="flex min-w-0 items-center gap-2">
          <SelectionCheckbox name={doc.name} selection={selection} />
          {favourite ? <FavouriteMarker /> : null}
          {renaming ? (
            <InlineRenameInput
              initial={doc.name}
              ariaLabel={`Rename ${doc.name}`}
              onCommit={onCommitRename}
              onCancel={onCancelRename}
              className="min-w-0 flex-1 rounded-control border border-brand-300 bg-white px-1 py-0 text-body text-slate-900 dark:border-brand-500/50 dark:bg-slate-900 dark:text-slate-100"
            />
          ) : (
            <Link
              href={href}
              {...preview.focusProps}
              className="truncate text-body text-slate-900 transition hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300"
            >
              <HighlightedTitle name={doc.name} />
            </Link>
          )}
          {/* The reader's tags (docs/specs/013-workspace/tags.md "Where tags show"), right after the name. */}
          <DocumentRowTags documentId={doc.id} />
          {local ? <ThisBrowserPill /> : null}
          {isGenerated(doc) ? <GeneratedPill /> : null}
          <PdfFactPills facts={doc.pdf} />
          {folderChip ? (
            <span className="hidden shrink-0 sm:inline-flex">
              <FolderChip label={folderChip.label} onOpen={folderChip.onOpen} />
            </span>
          ) : null}
        </span>
      </td>
      <td className={`${CELL_CLASS} ${SHOWN_FROM_CLASS.sm} text-center`}>
        <TypeCell stats={stats} />
      </td>
      <td className={`${CELL_CLASS} ${SHOWN_FROM_CLASS.md} text-center`}>
        <CommentsCell stats={stats} />
      </td>
      <td className={`${CELL_CLASS} ${SHOWN_FROM_CLASS.md} text-center`}>
        <AccessCell level={readerAccessOf(doc)} />
      </td>
      <td
        className={`${CELL_CLASS} ${SHOWN_FROM_CLASS.sm} whitespace-nowrap text-right text-supporting tabular-nums text-slate-600 dark:text-slate-300`}
      >
        {stats ? formatSize(stats, undefined, doc.pdf) : <NoValue label={NOT_COUNTED} />}
      </td>
      <td className={`${CELL_CLASS} ${SHOWN_FROM_CLASS.md}`}>
        <DateCell at={doc.createdAt} />
      </td>
      <td className={CELL_CLASS}>
        <DateCell at={doc.savedAt} />
      </td>
      <td className={`${CELL_CLASS} text-right`}>
        {renaming ? null : (
          <EllipsisTriggerButton
            {...menu.triggerProps}
            reveal
            size="md"
            label={`Menu for ${doc.name}`}
          />
        )}
        {menu.open ? (
          <DocumentEntryMenu entry={props} anchor={menu.triggerRef.current} onClose={menu.close} />
        ) : null}
        {renaming ? null : preview.surface}
      </td>
    </tr>
  );
}

// The preview's picture: the snapshot at card size, its name beneath. The same thumbnail the card
// shows, read from the page's cache the row's prefetch filled.
function DocumentPreview({ doc, ownerId }: { doc: PaneDocument; ownerId: string | null }) {
  return (
    <span className="flex flex-col gap-2">
      <DocumentThumbnail
        ownerId={ownerId}
        documentId={doc.id}
        version={doc.savedAt}
        empty={doc.empty}
        glyph={documentGlyphOf(doc)}
        shareCode={doc.shared?.shareCode}
        offline={isInThisBrowser(doc)}
        wide={PREVIEW_WIDE_PX}
        className="block h-44 w-full overflow-hidden rounded-control border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/40"
      />
      <span className="truncate px-0.5 text-supporting text-slate-900 dark:text-slate-100">
        {doc.name}
      </span>
    </span>
  );
}
