'use client';

// Card view for the Explorer page (docs/specs/006-document/document-snapshots.md): the same folders + documents
// the ListView shows, as a responsive grid of cards with a large SVG
// snapshot. Takes the SAME props as ListView so ExplorerPane can swap the
// two on the view toggle without re-wiring callbacks. Badge + actions
// menu come from document-row-shared, so list and card can't drift.

import Link from 'next/link';
import {
  documentEntryPropsFor,
  type CardViewProps,
  type DocumentEntryProps,
} from '@/app/explorer/explorer-view-props';
import { EllipsisTriggerButton } from '@/components/primitives/EllipsisTriggerButton';
import { InlineRenameInput } from '@/components/primitives/InlineRenameInput';
import { DocumentThumbnail } from '@/components/panels/DocumentThumbnail';
import { documentGlyphOf } from '@/lib/document-glyph';
import { OFFLINE_OWNER_ID } from '@/lib/offline/offline-store';
import { ThisBrowserPill } from '@/components/primitives/ThisBrowserPill';
import { GeneratedPill, isGenerated } from '@/components/primitives/GeneratedPill';
import { isInThisBrowser } from '@/lib/document-space';
import {
  DocumentEntryMenu,
  documentDragProps,
  hrefForDocument,
  ownerLabelFor,
  documentEntryAttributes,
  SELECTED_CARD,
} from './document-row-shared';
import { entrySelectionHandlers, SelectionCheckbox } from './entry-selection';
import {
  FavouriteMarker,
  FolderChip,
  VisibilityBadge,
  isMirrorable,
  useIconOnlyBadges,
} from './document-badges';
import { DriveNoticeMarker } from '@/components/drive/DriveNoticeMarker';
import { DocumentSyncMark } from '@/components/drive/DocumentSyncMark';
import { useRowMenu } from '@/components/primitives/useRowMenu';
import { FolderCard } from './explorer-folder-cards';
import {
  CARD_GRID,
  CARD_PREVIEW as previewArea,
  CARD_PREVIEW_WIDE_PX,
  CARD_SHELL as cardShell,
} from '@livedoc/ui';
import { RelativeTimeChip } from '@/components/primitives/RelativeTimeChip';
import { DocumentRowTags } from '@/components/tags/DocumentRowTags';
import { HighlightedTitle } from '@/app/explorer/lens/TitleHighlight';
import { useWindowedList } from '@/components/primitives/windowed-list/useWindowedList';
import { WindowGap, windowChildren } from '@/components/primitives/windowed-list/WindowGap';
import { useEntryKeys } from './explorer-entry-keys';
import { useExplorerListPlace } from './useExplorerListPlace';

// A row of cards' height before one is measured (preview, name, chips, the grid's gap).
const CARD_ROW_STRIDE_PX = 240;

export function CardView(props: CardViewProps) {
  const {
    folders,
    documents: liveDocs,
    onOpenFolder,
    onCommitRenameFolder,
    onCancelRenameFolder,
    renamingFolderId,
    folderActions,
    childrenCount,
    documentsCount,
    showVisibilityBadge = true,
  } = props;
  // Long folders draw only the rows of cards near the view (explorer-structure.md "Long lists").
  const { attachList, segments, cascading, onFocus, onDragStart } = useWindowedList({
    keys: useEntryKeys(folders, liveDocs),
    leading: folders.length,
    estimateStride: CARD_ROW_STRIDE_PX,
    grid: true,
    ...useExplorerListPlace(props.listKey),
  });
  return (
    <div
      ref={attachList}
      onFocus={onFocus}
      onDragStart={onDragStart}
      className={`${cascading ? 'lvd-cascade ' : ''}${CARD_GRID}`}
    >
      {windowChildren(
        segments,
        (i) => {
          const f = folders[i];
          if (f)
            return (
              <FolderCard
                key={f.id}
                folder={f}
                renaming={renamingFolderId === f.id}
                childCount={childrenCount(f.id) + documentsCount(f.id)}
                onOpen={() => onOpenFolder(f.id)}
                onCommitRename={(name) => onCommitRenameFolder(f.id, name)}
                onCancelRename={onCancelRenameFolder}
                getActions={(anchor) => folderActions(f, anchor)}
              />
            );
          const d = liveDocs[i - folders.length]!;
          return (
            <DocumentCard
              key={d.id}
              {...documentEntryPropsFor(props, d)}
              showVisibilityBadge={showVisibilityBadge}
              // Below the folder tiles, the first document starts a row of its own (folder-tiles.md "The tile").
              newRow={i === folders.length && folders.length > 0}
            />
          );
        },
        (height) => (
          <WindowGap as="div" height={height} />
        ),
      )}
    </div>
  );
}

function DocumentCard(
  props: DocumentEntryProps & {
    // Card-only: the list view shows visibility in its own column.
    showVisibilityBadge: boolean;
    newRow?: boolean;
  },
) {
  const {
    document: liveDoc,
    ownerId,
    showOwner,
    showVisibilityBadge,
    newRow = false,
    folderChip,
    renaming,
    onCommitRename,
    onCancelRename,
    favourite,
    selected = false,
    selection,
  } = props;
  const menu = useRowMenu({ disabled: renaming });
  const iconOnlyBadges = useIconOnlyBadges();
  const href = hrefForDocument(liveDoc);
  const ownerLabel = showOwner ? ownerLabelFor(liveDoc) : null;
  const thumbnail = (
    <DocumentThumbnail
      ownerId={ownerId}
      documentId={liveDoc.id}
      version={liveDoc.savedAt}
      empty={liveDoc.empty}
      glyph={documentGlyphOf(liveDoc)}
      shareCode={liveDoc.shared?.shareCode}
      offline={liveDoc.ownerId === OFFLINE_OWNER_ID}
      className="h-full w-full"
      wide={CARD_PREVIEW_WIDE_PX}
    />
  );

  return (
    <div
      className={`group ${cardShell}${newRow ? ' col-start-1' : ''}${selected ? ` ${SELECTED_CARD}` : ''}`}
      {...documentEntryAttributes(liveDoc.id, selected)}
      {...entrySelectionHandlers(selection)}
      onContextMenu={menu.onContextMenu}
      {...documentDragProps(liveDoc, renaming, selection?.together)}
    >
      {/* Larger snapshot. The whole preview links to the document unless
          we're renaming (then it's inert so the input keeps focus). */}
      {renaming ? (
        <span className={previewArea}>{thumbnail}</span>
      ) : (
        // A second way in for the pointer only: the title's link is the one keyboards and screen readers meet, so the
        // picture adds no tab stop and no name that differs from what it shows (WCAG 2.5.3 Label in Name).
        <Link href={href} className={previewArea} aria-hidden="true" tabIndex={-1}>
          {thumbnail}
        </Link>
      )}

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex items-start gap-1">
          <SelectionCheckbox name={liveDoc.name} selection={selection} />
          {renaming ? (
            <InlineRenameInput
              initial={liveDoc.name}
              ariaLabel={`Rename ${liveDoc.name}`}
              onCommit={onCommitRename}
              onCancel={onCancelRename}
              className="min-w-0 flex-1 rounded-control border border-brand-300 bg-white px-1 py-0 text-body text-slate-900 dark:border-brand-500/50 dark:bg-slate-900 dark:text-slate-100"
            />
          ) : (
            <Link
              href={href}
              className="min-w-0 flex-1 truncate text-body text-slate-900 transition hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300"
            >
              <HighlightedTitle name={liveDoc.name} />
            </Link>
          )}
          {renaming ? null : (
            <EllipsisTriggerButton {...menu.triggerProps} tuck label={`Menu for ${liveDoc.name}`} />
          )}
        </div>
        {/* The reader's tags (docs/specs/013-workspace/tags.md "Where tags show"), a line of their own so the meta
            row below keeps its time. */}
        <DocumentRowTags documentId={liveDoc.id} line />
        {/* Keep every column the list shows: owner, visibility, updated. */}
        {/* One line: the badges keep their size, the time gives way with an
            ellipsis, the sync mark holds the right edge. */}
        <div className="flex min-w-0 items-center gap-x-2 [&>*]:shrink-0">
          {isInThisBrowser(liveDoc) ? <ThisBrowserPill /> : null}
          {isGenerated(liveDoc) ? <GeneratedPill /> : null}
          {showVisibilityBadge ? (
            <VisibilityBadge document={liveDoc} iconOnly={iconOnlyBadges} />
          ) : null}
          {favourite ? <FavouriteMarker /> : null}
          <DriveNoticeMarker documentId={liveDoc.id} />
          {folderChip ? <FolderChip label={folderChip.label} onOpen={folderChip.onOpen} /> : null}
          {/* A flex box, so the time centres on the row like its neighbours;
              the time truncates itself. */}
          <span className="flex min-w-0 !shrink items-center">
            <RelativeTimeChip at={liveDoc.savedAt} />
          </span>
          {/* A flex box, not an inline span: an inline wrapper sits the mark on
              the text baseline and lifts it off the row's centre. */}
          <span className="ml-auto flex items-center">
            <DocumentSyncMark
              documentId={liveDoc.id}
              savedAt={liveDoc.savedAt}
              mirrorable={isMirrorable(liveDoc)}
            />
          </span>
        </div>
        {ownerLabel ? (
          <span className="truncate text-supporting text-slate-500 dark:text-slate-400">
            {ownerLabel}
          </span>
        ) : null}
      </div>
      {menu.open ? (
        <DocumentEntryMenu entry={props} anchor={menu.triggerRef.current} onClose={menu.close} />
      ) : null}
    </div>
  );
}
