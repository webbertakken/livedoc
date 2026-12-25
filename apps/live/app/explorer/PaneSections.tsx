'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState, type ReactNode } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import { useExplorer } from './ExplorerContext';
import { useExplorerDocumentsById } from './useDocumentEntryFor';
import {
  loadGalleryPane,
  loadHomePane,
  loadInboxPane,
  loadShapeLibrariesPane,
  loadTagsPane,
  loadTeamInvitesPane,
  loadTeamPane,
  loadThemesPane,
  loadTimelinePane,
  loadTrashSection,
} from './explorer-pane-code';
import { EmptyPane } from './ExplorerEmptyState';
import { FilteredEmpty, LoadFailed } from './lens/LensStates';
import { narrowRows } from './lens/pane-lens';
import { explorerPathFor } from './routes';
import type { PaneModel } from './usePaneModel';
import { SharedList, SkeletonRows, type PaneDocument } from './views';

// The heavier panes load on demand (explorer-pane-code.ts): each is only mounted on its own route, so none of them
// sit in the shared explorer chunk. Home and the Timeline are landing routes, split all the same: their code would
// otherwise ride with every other section's first paint.
const GalleryPane = dynamic(loadGalleryPane, { ssr: false });
const TrashSection = dynamic(loadTrashSection, { ssr: false });
const ThemesPane = dynamic(loadThemesPane, { ssr: false });
const ShapeLibrariesPane = dynamic(loadShapeLibrariesPane, { ssr: false });
const TeamPane = dynamic(loadTeamPane, { ssr: false });
const TeamInvitesPane = dynamic(loadTeamInvitesPane, { ssr: false });
const TimelinePane = dynamic(loadTimelinePane, { ssr: false });
const HomePane = dynamic(loadHomePane, { ssr: false });
const TagsPane = dynamic(loadTagsPane, { ssr: false });
const InboxPane = dynamic(loadInboxPane, { ssr: false });

/**
 * The body of the active section (docs/specs/013-workspace/folders.md): the sections with a pane of their own, the
 * states of a list, and the list itself as the caller draws it, so no two sections can drift apart.
 */
export function PaneSections({
  pane,
  renderDocuments,
  renderList,
}: {
  pane: PaneModel;
  /** A tag's documents, as the caller lists documents. */
  renderDocuments: (documents: PaneDocument[]) => ReactNode;
  /** The view's own folders and documents. */
  renderList: () => ReactNode;
}): ReactNode {
  const {
    selected,
    go,
    loading,
    ownerId,
    accountId,
    accountDisplayName,
    activity,
    lens,
    lensResult,
    failedReads,
    paneContent,
    refreshPersonal,
    shared,
    dismissShared,
    invites,
    acceptInvite,
    declineInvite,
    refreshTeams,
    movePersonalFolders,
    moveTeamDests,
    moveDocumentTo,
    timelineUnread,
    refreshAfterTeamPage,
  } = useExplorer();
  // The shared rows the pane's documents still show, in their order (best match first under a lens), by
  // id: a scan of the documents per shared row was quadratic, rerun on every keystroke in the lens (63 ms at
  // 1,000 rows).
  const shownShared = useMemo(() => {
    const byId = new Map(shared.map((s) => [s.id, s]));
    return paneContent.documents.flatMap((d) => byId.get(d.id) ?? []);
  }, [shared, paneContent.documents]);

  // Timeline, Home and the Inbox run ahead of the `loading` gate on purpose: that flag tracks the DOCUMENT lists,
  // which they don't read, and waiting on them would show document skeletons before their own.
  return selected.kind === 'home' ? (
    // Ahead of the `loading` gate, like the Timeline: Home reads its own data.
    ownerId ? (
      <HomePane
        ownerId={ownerId}
        onSeen={timelineUnread.clear}
        timelineHref={explorerPathFor({ kind: 'timeline' })}
        onSeeTimeline={() => go({ kind: 'timeline' })}
        recentHref={explorerPathFor({ kind: 'recent' })}
        onSeeMore={() => go({ kind: 'recent' })}
        importToolbar={pane.imports.toolbar}
        documentMenus={pane.homeDocumentMenus}
      />
    ) : null
  ) : selected.kind === 'timeline' ? (
    ownerId ? (
      <TimelinePane feed={pane.timeline} ownerId={ownerId} onShowHistory={pane.showHistory} />
    ) : null
  ) : selected.kind === 'inbox' ? (
    // Like the Timeline, ahead of the document-list `loading` gate: the
    // section reads its own feed (docs/specs/013-workspace/inbox.md §5).
    ownerId ? (
      <InboxPane feed={activity} ownerId={ownerId} />
    ) : null
  ) : loading ? (
    <SkeletonRows />
  ) : selected.kind === 'invites' ? (
    <TeamInvitesPane
      invites={invites}
      onAccept={(invite) =>
        void acceptInvite(invite).then((teamId) => {
          if (teamId) go({ kind: 'team', id: teamId });
        })
      }
      onDecline={(invite) => void declineInvite(invite)}
    />
  ) : selected.kind === 'team' ? (
    ownerId ? (
      <TeamPane
        ownerId={ownerId}
        teamId={selected.id}
        accountId={accountId ?? null}
        accountDisplayName={accountDisplayName}
        onTeamsChanged={() => void refreshTeams()}
        onLeftTeam={() => go({ kind: 'home' })}
        onLoadResult={pane.setTeamFound}
        // The shared-documents move picker offers every space (docs/specs/013-workspace/team-shared-documents.md):
        // the personal tree + each team, with `moveDocumentTo` routing a
        // cross-scope pick from the document's current placement.
        moveDests={{ personalFolders: movePersonalFolders, teams: moveTeamDests }}
        onMoveDocumentTo={moveDocumentTo}
        // What the team page changes, the sidebar, search and every move picker show at once.
        onLibraryChange={refreshAfterTeamPage}
        // The team library reads its own rows, so it narrows them itself.
        lens={{
          active: lensResult.active,
          input: lens.input,
          issues: lens.parsed.issues,
          narrow: (rows) => narrowRows(rows, lens.parsed.lens, ownerId, lens.now),
          clear: () => lens.setInput(''),
        }}
      />
    ) : null
  ) : selected.kind === 'gallery' ? (
    ownerId ? (
      <GalleryPane ownerId={ownerId} />
    ) : null
  ) : selected.kind === 'themes' ? (
    <ThemesPane />
  ) : selected.kind === 'shape-libraries' ? (
    <ShapeLibrariesPane />
  ) : selected.kind === 'trash' ? (
    <TrashSection />
  ) : selected.kind === 'tags' ? (
    <TagsPane
      documents={pane.taggable}
      tagId={selected.id}
      onOpenTag={pane.tagsPage.openTag}
      onNewTag={pane.tagsPage.newTag}
      renderDocuments={renderDocuments}
    />
  ) : (selected.kind === 'shared' ? failedReads.shared : failedReads.documents) ? (
    // A failed read never reads as an empty account (explorer-filters.md "States").
    <LoadFailed onRetry={() => (ownerId ? void refreshPersonal(ownerId) : undefined)} />
  ) : lensResult.empty ? (
    <EmptyPane selected={selected} />
  ) : lensResult.active && lensResult.shown === 0 ? (
    <FilteredEmpty issues={lens.parsed.issues} onClear={() => lens.setInput('')} />
  ) : selected.kind === 'shared' ? (
    <SharedList shared={shownShared} ownerId={ownerId} onDismiss={(id) => void dismissShared(id)} />
  ) : (
    renderList()
  );
}

const DocumentHistoryDialog = lazyPart('DocumentHistoryDialog', () =>
  import('@/components/panels/DocumentHistoryDialog').then((m) => m.DocumentHistoryDialog),
);

/** One document's own history (docs/specs/013-workspace/timeline.md §3.4), opened from a row's menu. Lives at the pane
 *  level rather than per row so only one is ever mounted, from the first one opened on: its code comes with it. */
export function PaneHistoryDialog({ pane }: { pane: PaneModel }) {
  const { ownerId } = useExplorer();
  // The dialog's header and summary read the document's row (whose it is, when made).
  const documentsById = useExplorerDocumentsById();
  const { historyFor } = pane;
  const [asked, setAsked] = useState(false);
  if (historyFor && !asked) setAsked(true);
  if (!ownerId || !asked) return null;
  return (
    <DocumentHistoryDialog
      open={historyFor !== null}
      onClose={pane.closeHistory}
      ownerId={ownerId}
      documentId={historyFor?.id ?? null}
      documentName={historyFor?.name ?? null}
      document={historyFor ? documentsById.get(historyFor.id) : undefined}
    />
  );
}
