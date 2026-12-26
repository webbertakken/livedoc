'use client';

// Presentational primitives for the Explorer page (docs/specs/013-workspace/folders.md). Lifted
// out of page.tsx so the route file can focus on data flow
// (state, effects, api calls) rather than 800 lines of pure render
// markup. Every export here is a stateless or near-stateless React
// component that takes its data and callbacks via props: no module-
// level state, no api calls. The page wires them together.

import { SIZING_SCALE } from '@livedoc/tailwind-config/sizing';
import Link from 'next/link';
import { documentEntryPropsFor, type ExplorerViewProps } from '@/app/explorer/explorer-view-props';
import type { SharedWithItem } from '@/lib/api-client';
import { EmptyPane } from './ExplorerEmptyState';
import { DocumentRow } from './explorer-route-document-row';
import { FolderRow } from './folder-row';
import { SHARED_CHIP } from './pane-document';
import { DocumentThumbnail } from '@/components/panels/DocumentThumbnail';
import { RelativeTimeChip } from '@/components/primitives/RelativeTimeChip';
import { DISMISS_SHARED, DismissSharedIcon } from '@/components/primitives/dismiss-shared';
import { HoverCard } from '@livedoc/ui';
import { LIST_CARD } from '@/components/primitives/surface-classes';
import { HighlightedTitle } from '@/app/explorer/lens/TitleHighlight';
import { useWindowedList } from '@/components/primitives/windowed-list/useWindowedList';
import { WindowGap, windowChildren } from '@/components/primitives/windowed-list/WindowGap';
import { useEntryKeys } from './explorer-entry-keys';
import { useExplorerListPlace } from './useExplorerListPlace';

// A List view row's height before one is measured: the scale's row (sizing.md "Heights").
const LIST_ROW_STRIDE_PX = SIZING_SCALE.height.row;

// The pane header lives in its own file now; re-exported so callers keep
// importing it from the views barrel.
export { PaneHeader } from './PaneHeader';
export { menuHandlers as folderMenuHandlers } from './folder-menu-handlers';
export { FolderRow };

export { sharedToPaneDocument } from './pane-document';
export type { PaneDocument, SelectedNode } from './pane-document';

// ---------- Right pane primitives ---------------------------------

export function ListView(props: ExplorerViewProps) {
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
    showOwner = false,
  } = props;
  // Long folders draw only the rows near the view (explorer-structure.md "Long lists").
  const { attachList, segments, cascading, onFocus, onDragStart } = useWindowedList({
    keys: useEntryKeys(folders, liveDocs),
    leading: folders.length,
    estimateStride: LIST_ROW_STRIDE_PX,
    aria: { kind: 'list' },
    ...useExplorerListPlace(props.listKey),
  });
  return (
    <div className={LIST_CARD}>
      <div
        className={
          'grid grid-cols-[1fr_140px_40px] items-center gap-2 border-b border-slate-200 bg-slate-50/70 min-h-row px-4 text-supporting text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400 ' +
          (showOwner
            ? 'sm:grid-cols-[1fr_110px_90px_140px_40px]'
            : 'sm:grid-cols-[1fr_90px_140px_40px]')
        }
      >
        <span>Name</span>
        {showOwner ? <span className="hidden sm:block">Owner</span> : null}
        <span className="hidden sm:block">Visibility</span>
        <span>Updated</span>
        <span aria-hidden></span>
      </div>
      <ul
        ref={attachList}
        onFocus={onFocus}
        onDragStart={onDragStart}
        className={`${cascading ? 'lvd-cascade ' : ''}divide-y divide-slate-100 dark:divide-slate-700/60`}
      >
        {windowChildren(
          segments,
          (i) => {
            const f = folders[i];
            if (f)
              return (
                <FolderRow
                  key={f.id}
                  folder={f}
                  renaming={renamingFolderId === f.id}
                  childCount={childrenCount(f.id) + documentsCount(f.id)}
                  onOpen={() => onOpenFolder(f.id)}
                  onCommitRename={(name) => onCommitRenameFolder(f.id, name)}
                  onCancelRename={onCancelRenameFolder}
                  getActionsForAnchor={(anchor) => folderActions(f, anchor)}
                />
              );
            const d = liveDocs[i - folders.length]!;
            return <DocumentRow key={d.id} {...documentEntryPropsFor(props, d)} />;
          },
          (height) => (
            <WindowGap as="li" height={height} />
          ),
        )}
      </ul>
    </div>
  );
}

export function SharedList({
  shared,
  ownerId,
  onDismiss,
}: {
  shared: SharedWithItem[];
  // Viewer identity for each row's thumbnail fetch (docs/specs/006-document/document-snapshots.md); the share
  // code on the item authorises the read.
  ownerId: string | null;
  onDismiss: (id: string) => void;
}) {
  if (shared.length === 0) {
    return <EmptyPane selected={{ kind: 'shared' }} />;
  }
  return (
    <div className={LIST_CARD}>
      <div className="grid grid-cols-[1fr_60px_140px_40px] items-center gap-2 border-b border-slate-200 bg-slate-50/70 min-h-row px-4 text-supporting text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400 sm:grid-cols-[1fr_110px_60px_140px_40px]">
        <span>Name</span>
        <span className="hidden sm:block">Owner</span>
        <span>Role</span>
        <span>Updated</span>
        <span aria-hidden></span>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
        {shared.map((s) => (
          <li
            key={s.id}
            className="group grid min-h-row grid-cols-[1fr_60px_140px_40px] items-center gap-2 px-4 transition pointer-coarse:min-h-11 hover:bg-slate-50 dark:hover:bg-slate-700 sm:grid-cols-[1fr_110px_60px_140px_40px]"
          >
            <Link
              href={`/document/${s.id}?s=${encodeURIComponent(s.shareCode)}`}
              className="flex min-w-0 items-center gap-2 truncate text-body text-slate-900 hover:text-brand-700 dark:text-slate-100 dark:hover:text-brand-300"
            >
              <DocumentThumbnail
                ownerId={ownerId}
                documentId={s.id}
                version={s.savedAt}
                empty={s.empty}
                shareCode={s.shareCode}
              />
              <span className="truncate">
                <HighlightedTitle name={s.name} />
              </span>
            </Link>
            <span className="hidden truncate text-supporting text-slate-500 sm:block dark:text-slate-400">
              {s.ownerName || 'Unknown owner'}
            </span>
            <span className="inline-flex w-fit items-center rounded-full bg-emerald-50 px-2 py-0.5 text-supporting text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30">
              {SHARED_CHIP[s.role]}
            </span>
            <RelativeTimeChip at={s.savedAt} />
            <HoverCard title={DISMISS_SHARED.title} description={DISMISS_SHARED.description}>
              <button
                type="button"
                onClick={() => onDismiss(s.id)}
                aria-label={DISMISS_SHARED.ariaLabel(s.name)}
                className="inline-flex size-chip items-center justify-center rounded-control text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-600 dark:hover:text-slate-200"
              >
                <DismissSharedIcon />
              </button>
            </HoverCard>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- States: empty / loading / unauthenticated -------------

// Loading placeholder rows. Framed by default (the pane's own card);
// `framed={false}` for a host that already draws the card, like the team
// library, which also asks for fewer rows.
export function SkeletonRows({ count = 6, framed = true }: { count?: number; framed?: boolean }) {
  const rows = (
    <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
      {Array.from({ length: count }).map((_, i) => (
        <li key={i} className="flex min-h-row items-center gap-3 px-4 pointer-coarse:min-h-11">
          <span className="size-icon-row animate-pulse rounded-control bg-slate-200 dark:bg-slate-700" />
          <span className="h-icon-row flex-1 animate-pulse rounded-control bg-slate-200 dark:bg-slate-700" />
          <span className="h-icon-row w-24 animate-pulse rounded-control bg-slate-200 dark:bg-slate-700" />
        </li>
      ))}
    </ul>
  );
  if (!framed) return rows;
  return <div className={LIST_CARD}>{rows}</div>;
}
