'use client';

import Link from 'next/link';
import { EllipsisTriggerButton } from '@/components/primitives/EllipsisTriggerButton';
import { useRowMenu } from '@/components/primitives/useRowMenu';
import { InlineRenameInput } from '@/components/primitives/InlineRenameInput';
import { DocumentThumbnail } from '@/components/panels/DocumentThumbnail';
import { documentGlyphOf } from '@/lib/document-glyph';
import { OFFLINE_OWNER_ID } from '@/lib/offline/offline-store';
import type { DocumentEntryProps } from '@/app/explorer/explorer-view-props';
import {
  DocumentEntryMenu,
  documentDragProps,
  hrefForDocument,
  ownerLabelFor,
  documentEntryAttributes,
  SELECTED_ROW,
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
import { RelativeTimeChip } from '@/components/primitives/RelativeTimeChip';
import { ThisBrowserPill } from '@/components/primitives/ThisBrowserPill';
import { GeneratedPill, isGenerated } from '@/components/primitives/GeneratedPill';
import { isInThisBrowser } from '@/lib/document-space';
import { DocumentRowTags } from '@/components/tags/DocumentRowTags';
import { HighlightedTitle } from '@/app/explorer/lens/TitleHighlight';

// One document row in the full-page /explorer list (open / rename / move /
// duplicate / delete + the drag source). Split out of views.tsx; rendered
// beside the FolderRows there. The badge + actions menu come
// from document-row-shared so the card view (CardView) can't drift. The
// team library (TeamSharedDocuments) renders this same row.
export function DocumentRow(props: DocumentEntryProps) {
  const {
    document: liveDoc,
    ownerId,
    renaming,
    onCommitRename,
    onCancelRename,
    favourite,
    showOwner = false,
    folderChip,
    showVisibility = true,
    selected = false,
    selection,
  } = props;
  const menu = useRowMenu({ disabled: renaming });
  const iconOnlyBadges = useIconOnlyBadges();
  const href = hrefForDocument(liveDoc);

  const titleNode = renaming ? (
    <InlineRenameInput
      initial={liveDoc.name}
      ariaLabel={`Rename ${liveDoc.name}`}
      onCommit={onCommitRename}
      onCancel={onCancelRename}
      className="rounded-control border border-brand-300 bg-white px-1 py-0 text-body text-slate-900 dark:border-brand-500/50 dark:bg-slate-900 dark:text-slate-100"
    />
  ) : (
    <Link
      href={href}
      className="truncate text-body text-slate-900 transition hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300"
    >
      <HighlightedTitle name={liveDoc.name} />
    </Link>
  );

  return (
    <li
      className={
        'group grid grid-cols-[1fr_140px_40px] min-h-row items-center gap-2 px-4 transition pointer-coarse:min-h-11 hover:bg-slate-50 dark:hover:bg-slate-700 ' +
        (showOwner
          ? 'sm:grid-cols-[1fr_110px_90px_140px_40px]'
          : 'sm:grid-cols-[1fr_90px_140px_40px]') +
        (selected ? ` ${SELECTED_ROW}` : '')
      }
      {...documentEntryAttributes(liveDoc.id, selected)}
      {...entrySelectionHandlers(selection)}
      // Right-click anywhere on the row opens the same actions menu as the
      // ellipsis button (anchored to it).
      onContextMenu={menu.onContextMenu}
      {...documentDragProps(liveDoc, renaming, selection?.together)}
    >
      <span className="flex min-w-0 items-center gap-2">
        <SelectionCheckbox name={liveDoc.name} selection={selection} />
        <DocumentThumbnail
          ownerId={ownerId}
          documentId={liveDoc.id}
          version={liveDoc.savedAt}
          empty={liveDoc.empty}
          glyph={documentGlyphOf(liveDoc)}
          shareCode={liveDoc.shared?.shareCode}
          offline={liveDoc.ownerId === OFFLINE_OWNER_ID}
        />
        {/* Before the name, so a column of rows shows its stars in one
            vertical line you can scan rather than at ragged name-end
            positions (docs/specs/013-workspace/favourites.md). */}
        {favourite ? <FavouriteMarker /> : null}
        <DriveNoticeMarker documentId={liveDoc.id} />
        {titleNode}
        {/* The reader's tags (docs/specs/013-workspace/tags.md "Where tags show"), right after the name. */}
        <DocumentRowTags documentId={liveDoc.id} compactOnPhone />
        {/* Beside the name at every width: the visibility column hides on a phone. */}
        {isInThisBrowser(liveDoc) ? <ThisBrowserPill /> : null}
        {isGenerated(liveDoc) ? <GeneratedPill /> : null}
        {folderChip ? (
          <span className="hidden shrink-0 sm:inline-flex">
            <FolderChip label={folderChip.label} onOpen={folderChip.onOpen} />
          </span>
        ) : null}
      </span>
      {showOwner ? (
        <span className="hidden truncate text-supporting text-slate-500 sm:block dark:text-slate-400">
          {ownerLabelFor(liveDoc)}
        </span>
      ) : null}
      {/* Flex, so the badge centres on the row like the time beside it. */}
      <span className="hidden sm:flex sm:items-center">
        {showVisibility ? <VisibilityBadge document={liveDoc} iconOnly={iconOnlyBadges} /> : null}
      </span>
      {/* The sync mark at the column's right edge, so the marks line up. */}
      <span className="flex min-w-0 items-center justify-between gap-2">
        <span className="flex min-w-0 items-center">
          <RelativeTimeChip at={liveDoc.savedAt} />
        </span>
        <DocumentSyncMark
          documentId={liveDoc.id}
          savedAt={liveDoc.savedAt}
          mirrorable={isMirrorable(liveDoc)}
        />
      </span>
      {renaming ? (
        <span />
      ) : (
        <EllipsisTriggerButton
          {...menu.triggerProps}
          size="md"
          label={`Menu for ${liveDoc.name}`}
        />
      )}
      {menu.open ? (
        <DocumentEntryMenu entry={props} anchor={menu.triggerRef.current} onClose={menu.close} />
      ) : null}
    </li>
  );
}
