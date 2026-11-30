'use client';

import { LocalMovePrompt } from '@/components/dialogs/LocalMovePrompt';
import dynamic from 'next/dynamic';
import { dropSettingsLink } from '@/lib/settings-link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Brand, ProductNavLinks } from '@livedoc/ui';
import { AccountControls } from '@/components/chrome/AccountControls';
import { LensField } from './lens/LensField';
import { LensAnnouncer } from './lens/LensStates';
import { ChromeControls } from '@/components/chrome/ChromeControls';
import { TeamFormModal } from '@/components/dialogs/TeamFormModal';
import { useAccessEndedToast } from './useAccessEndedToast';
import { commitUserPreferences } from '@/lib/user-preferences';
import { useSearchShortcut } from '@/hooks/ui/useSearchShortcut';
import { prefetchWhenIdle } from '@/lib/idle-prefetch';
import { afterExplorerSettled, markExplorerSettled, settlesWithItsLists } from './explorer-settled';
import { CustomThemeProvider } from '@/components/primitives/CustomThemeProvider';
import { ShapeLibraryProvider } from '@/components/primitives/ShapeLibraryProvider';
import { DocumentTagsProvider } from '@/components/tags/DocumentTagsProvider';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { ExplorerProvider, useExplorer } from './ExplorerContext';
import { FileDropProvider } from './file-drop/FileDropContext';
import { FileDropZone } from './file-drop/FileDropZone';
import { UploadListSlot } from './file-drop/UploadListSlot';
import { ExplorerSidebar } from './sidebar/ExplorerSidebar';
import { SectionsDrawer } from './SectionsDrawer';
import { useExplorerState } from './useExplorerState';
import { teamFolderPath } from './routes';
import { searchPanelSources } from '@/components/panels/search-panel-sources';
import { explorerSurfaceFlags, useExplorerSurface } from './explorer-surface';
import { explorerPathFor } from './routes';
import { WorkbenchOpenLink } from '@/components/chrome/WorkbenchChrome';
import { assignAppLocation } from '@/lib/app-location';
import { bindNewDocumentCreator } from '@/lib/new-document/new-document-creator';

// Search draws only while open, so the panel and the catalogues it searches (the help registry, the settings
// catalogue) load apart from the Explorer, fetched once the page is idle so the first press of the search key finds
// them in (docs/specs/016-platform/web-performance.md "A surface that is not on screen loads when it is").
const loadExplorerSearch = () => import('./ExplorerSearch').then((m) => m.ExplorerSearch);
const EXPLORER_SEARCH_CODE = [loadExplorerSearch] as const;
const ExplorerSearch = dynamic(loadExplorerSearch, { ssr: false });

// Settings and the move picker mount only while open, so they load on first open rather than
// with every Explorer page: Settings alone carries every category's panes.
const SettingsDialog = dynamic(
  () => import('@/components/dialogs/SettingsDialog').then((m) => m.SettingsDialog),
  { ssr: false },
);
const MoveToFolderDialog = dynamic(
  () => import('@/components/dialogs/MoveToFolderDialog').then((m) => m.MoveToFolderDialog),
  { ssr: false },
);

// Sidebar width. Wide enough for ~3 levels of indented folder names,
// narrow enough that the list view keeps its breathing room.
const SIDEBAR_WIDTH = 256;

// The Explorer chrome (docs/specs/013-workspace/folders.md): header, desktop sidebar, mobile
// drawer, and the cross-section overlays (move picker, new-team
// modal, search), wrapped around whichever /explorer/<section> route
// page is active. Rendered by app/explorer/layout.tsx so the chrome —
// and all the state behind it — persists across section navigations;
// only the right pane (children) changes.
export function ExplorerShell({ children }: { children: ReactNode }) {
  const state = useExplorerState();
  const surface = explorerSurfaceFlags(useExplorerSurface());
  // Who the New Document menu makes documents as (new-document-creator.ts): the person this shell has settled.
  const { ownerId, accountId } = state;
  useEffect(
    () => (ownerId ? bindNewDocumentCreator({ ownerId, signedIn: !!accountId }) : undefined),
    [ownerId, accountId],
  );
  // Wait for the session to settle so a signed-in user never momentarily
  // reads the localStorage guest id and refreshes against the wrong
  // owner. After this gate, `ownerId` is either the account id or
  // the guest UUID (never null in practice).
  if (!state.authLoaded) return null;
  return (
    <ExplorerProvider value={state}>
      {/* Owner-scoped custom themes (docs/specs/011-theme/custom-themes.md) so the Themes section + its
          builder share one source of truth, keyed by the same owner id
          the rest of the Explorer uses. */}
      <CustomThemeProvider ownerId={state.ownerId}>
        {/* The owner's shape libraries (docs/specs/013-workspace/shape-libraries.md): the Shape
            libraries page and the draw.io import share them. */}
        <ShapeLibraryProvider ownerId={state.ownerId}>
          {/* The reader's tags (docs/specs/013-workspace/tags.md): the sidebar's Tags rows, the Tags page, every
              row's chips and every document menu's Tags read the one list. */}
          <DocumentTagsProvider ownerId={state.ownerId}>
            {/* Files dropped from the computer (docs/specs/013-workspace/explorer-file-drop.md): one controller for
                the page, so the sidebar's folders and the pane share it and its list outlives a navigation. */}
            <FileDropProvider
              ownerId={state.ownerId}
              signedIn={!!state.accountId}
              refresh={state.refreshPersonal}
            >
              <ShellChrome>{children}</ShellChrome>
            </FileDropProvider>
          </DocumentTagsProvider>
        </ShapeLibraryProvider>
      </CustomThemeProvider>
      {/* Moving this browser's documents in This Browser after signing in
          (docs/specs/014-identity/auth-and-guest-access.md). */}
      {surface.guestPrompts ? <LocalMovePrompt /> : null}
    </ExplorerProvider>
  );
}

function ShellChrome({ children }: { children: ReactNode }) {
  const {
    documents: liveDocs,
    folders,
    shared,
    teams,
    teamFolders,
    teamDocuments,
    go,
    mobileNavOpen,
    setMobileNavOpen,
    searchOpen,
    setSearchOpen,
    settingsOpen,
    setSettingsOpen,
    settingsFocus,
    setSettingsFocus,
    settingsCategory,
    openSettingsOn,
    setSettingsCategory,
    settingsSection,
    setSettingsSection,
    moveTarget,
    setMoveTarget,
    movePersonalFolders,
    moveTeamDests,
    moveDocumentTo,
    moveDocumentsTo,
    moveFolderToParent,
    createMoveFolder,
    teamsEnabled,
    teamModalOpen,
    setTeamModalOpen,
    hookCreateTeam,
    ownerId,
    prefs,
    lens,
    lensResult,
    selected,
    loading,
  } = useExplorer();
  // In a workspace frame: no app header, account menu, Settings or Teams administration (explorer-surface.ts).
  const surface = explorerSurfaceFlags(useExplorerSurface());
  // Navigating to another section clears a crashed pane's notice.
  const pathname = usePathname();
  // Cmd/Ctrl+K and Cmd/Ctrl+. open search here as in the editor (docs/specs/007-editor/command-palette.md).
  useSearchShortcut(() => setSearchOpen(true));
  // A section drawn from the Explorer's lists has drawn once they land (Home says so itself); what is fetched
  // ahead waits for that (explorer-settled.ts), search here and the editor's code in InPlaceEditor.
  const drawnWithLists = settlesWithItsLists(selected.kind);
  useEffect(() => {
    if (!loading && drawnWithLists) markExplorerSettled();
  }, [loading, drawnWithLists]);
  useEffect(() => afterExplorerSettled(() => prefetchWhenIdle(EXPLORER_SEARCH_CODE)), []);

  // Settings live in the bottom bar's gear (same synced UserPreferences as
  // the editor, docs/specs/007-editor/user-preferences.md). The prefs themselves are owned by
  // useExplorerState — the pane reads them too (Recent honours the
  // hidden-from-Recent list, docs/specs/013-workspace/hide-from-recent.md), and a second useState here would
  // drift the moment either wrote.

  // Arrived here because a pass was revoked under an open document: say so (lib/access-notice.ts).
  useAccessEndedToast();

  return (
    <div className="relative flex min-h-dvh flex-col bg-slate-50 dark:bg-slate-900">
      {/* pr-0 so the account control (a full-height, left-bordered toolbar
          button) sits flush to the right edge instead of leaving a 16px gap
          after it; pl-4 keeps the brand padded on the left. */}
      {/* The search field (docs/specs/013-workspace/explorer-filters.md "The field") sits left of the
          account; below `sm` it wraps onto its own full-width row, so the header grows rather than
          squeezing the brand. */}
      {/* On a desktop the header is three columns, the field centred between the brand and the account on every
          page; each side grows to its content first, so a narrow desktop never overlaps them. */}
      {surface.appHeader ? (
        <header className="sticky top-0 z-[var(--z-chrome)] flex shrink-0 flex-wrap items-center justify-between gap-x-4 border-y border-slate-200 bg-white/85 pl-4 pr-0 backdrop-blur sm:h-14 sm:flex-nowrap lg:grid lg:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] dark:border-slate-700 dark:bg-slate-900/85">
          <div className="flex h-14 items-center gap-3 lg:col-start-1">
            <Brand href="/" size="md" assemble />
          </div>
          <div className="order-last w-full pb-2 pr-4 sm:order-none sm:ml-auto sm:w-auto sm:pb-0 sm:pr-0 lg:col-start-2 lg:ml-0">
            <LensField lens={lens} subjects={lensResult.subjects} />
            {/* Counts what the lens left once typing settles; the team library counts its own. */}
            <LensAnnouncer
              input={lens.input}
              shown={lensResult.shown}
              total={lensResult.total}
              muted={lens.view === null || selected.kind === 'team'}
            />
          </div>
          <div className="flex h-14 items-stretch lg:col-start-3 lg:justify-self-end">
            <AccountControls look="header" onOpenAccount={() => openSettingsOn('account')} />
          </div>
        </header>
      ) : (
        // A workspace frame keeps the Explorer's field in a slim bar of its own (WB61): no brand or account.
        <div className="sticky top-0 z-[var(--z-chrome)] flex h-12 shrink-0 items-center border-b border-slate-200 bg-white/85 px-4 backdrop-blur dark:border-slate-700 dark:bg-slate-900/85">
          <div className="w-full sm:mx-auto sm:max-w-md">
            <LensField lens={lens} subjects={lensResult.subjects} />
            <LensAnnouncer
              input={lens.input}
              shown={lensResult.shown}
              total={lensResult.total}
              muted={lens.view === null || selected.kind === 'team'}
            />
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 pb-16 pt-6 sm:px-6">
        {/* ---------- Sidebar tree ---------- */}
        {/* Hidden on mobile: at 375px the 256px sidebar swallows
            the right pane entirely. Users on a phone navigate via
            the right pane (folder rows + the existing header search
            button); the full sidebar tree is desktop chrome. */}
        <aside
          className="hidden shrink-0 self-start sm:block"
          style={{ width: SIDEBAR_WIDTH }}
          aria-label="Sections"
        >
          {/* The tree sits in a card beside the pane (docs/specs/013-workspace/explorer-structure.md "Look"). */}
          <div className="sticky top-20 rounded-surface border border-slate-200 bg-white px-3 py-5 shadow-sm dark:border-slate-700 dark:bg-slate-800">
            <AreaErrorBoundary area="ExplorerSidebar" fallback="panel">
              <ExplorerSidebar />
            </AreaErrorBoundary>
          </div>
        </aside>

        {/* ---------- Mobile section drawer ---------- */}
        {/* The sidebar is hidden below `sm`; this slides the same tree in
            from the left, opened by the hamburger in the pane header. */}
        {mobileNavOpen ? (
          <SectionsDrawer onClose={() => setMobileNavOpen(false)}>
            <AreaErrorBoundary area="ExplorerSidebar" fallback="panel">
              <ExplorerSidebar />
            </AreaErrorBoundary>
          </SectionsDrawer>
        ) : null}

        {/* ---------- Right pane: the active section route ---------- */}
        <section className="relative min-w-0 flex-1" data-explorer-pane="">
          <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={pathname}>
            {children}
          </AreaErrorBoundary>
          <FileDropZone />
        </section>
        <UploadListSlot />
      </main>

      {/* Bottom bar (docs/specs/007-editor/live-app.md): the same strip as the editor's tab bar, minus
          the tabs — the shared right-hand control cluster (search / GitHub /
          settings / dark-mode). Sticky so it stays in view while the dashboard
          scrolls. */}
      <div
        // The toasts stand on it (docs/specs/004-interface-design/toasts.md "Placement").
        data-toast-floor=""
        className="sticky bottom-0 z-[var(--z-chrome)] flex h-12 shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-white px-3 dark:border-slate-800 dark:bg-slate-900"
      >
        {/* The footer links (docs/specs/013-workspace/explorer-structure.md "Layout"): Home, the Editor, Help and
            Telemetry. Left out in a workspace frame, like GitHub. */}
        {surface.appLinks ? (
          <ProductNavLinks
            current="explorer"
            className="mr-auto min-w-0 overflow-x-auto [scrollbar-width:none]"
          />
        ) : null}
        <ChromeControls
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSettings={surface.settings ? () => setSettingsOpen(true) : undefined}
          github={surface.appLinks}
          // Report a Bug sits beside the header's account; a workspace frame has no header, so it keeps it here.
          reportBug={!surface.appHeader}
          appearance={surface.appearance}
        />
        {/* A workspace frame's Open in LiveDoc: this view in a full tab. */}
        {surface.appHeader ? null : (
          <WorkbenchOpenLink
            href={explorerPathFor(selected)}
            labelled
            description="Opens this view in a full tab."
          />
        )}
      </div>

      {/* Move-destination modal (docs/specs/013-workspace/folders.md + docs/specs/013-workspace/team-shared-documents.md): the shared
          placement browser (docs/specs/006-document/offline-mode.md's Save In UI) for every document
          (personal or team) and for folder re-parenting. It offers
          "My Documents" plus each team as a space (for document moves);
          `moveDocumentTo` routes the pick from the subject's current
          placement. Folder moves are personal-only, so they pass no
          teams. The New Folder tile creates in the picked scope. */}
      {moveTarget
        ? (() => {
            // A selection moves as one: its count for a name, and the place they all share, if they do.
            const ids = moveTarget.kind === 'documents' ? moveTarget.ids : [];
            const placeOf = (id: string) => {
              const team = teamDocuments.find((d) => d.id === id);
              return team
                ? { teamId: team.team.id, folderId: team.folderId }
                : { teamId: null, folderId: liveDocs.find((d) => d.id === id)?.folderId ?? null };
            };
            const shared = ids.map(placeOf);
            const together = shared.every(
              (p) => p.teamId === shared[0]?.teamId && p.folderId === shared[0]?.folderId,
            );
            const teamRow =
              moveTarget.kind === 'document'
                ? teamDocuments.find((d) => d.id === moveTarget.id)
                : undefined;
            const personalRow =
              moveTarget.kind === 'document'
                ? liveDocs.find((d) => d.id === moveTarget.id)
                : undefined;
            const folderRow =
              moveTarget.kind === 'folder'
                ? folders.find((f) => f.id === moveTarget.id)
                : undefined;
            const subjectName =
              moveTarget.kind === 'documents'
                ? `${ids.length} documents`
                : teamRow?.name || personalRow?.name || folderRow?.name || 'Untitled';
            const currentTeamId =
              moveTarget.kind === 'documents'
                ? together
                  ? (shared[0]?.teamId ?? null)
                  : null
                : (teamRow?.team.id ?? null);
            const currentFolderId =
              moveTarget.kind === 'folder'
                ? (folderRow?.parentId ?? null)
                : moveTarget.kind === 'documents'
                  ? together
                    ? (shared[0]?.folderId ?? null)
                    : null
                  : (teamRow?.folderId ?? personalRow?.folderId ?? null);
            return (
              <MoveToFolderDialog
                subjectName={subjectName}
                subjectKind={moveTarget.kind === 'folder' ? 'folder' : 'document'}
                personalFolders={movePersonalFolders}
                teams={moveTarget.kind === 'folder' ? undefined : moveTeamDests}
                currentTeamId={currentTeamId}
                currentFolderId={currentFolderId}
                onCreateFolder={createMoveFolder}
                // A document can be moved into a team made on the spot;
                // folder moves stay personal, and guests have no teams.
                onCreateTeam={
                  teamsEnabled && moveTarget.kind !== 'folder'
                    ? async (name) => {
                        const team = await hookCreateTeam({ name });
                        return team ? { id: team.id, name: team.name } : null;
                      }
                    : undefined
                }
                onPick={(dest) => {
                  if (moveTarget.kind === 'folder')
                    moveFolderToParent(moveTarget.id, dest.folderId);
                  else if (moveTarget.kind === 'documents') void moveDocumentsTo(ids, dest);
                  else moveDocumentTo(moveTarget.id, dest);
                }}
                onClose={() => setMoveTarget(null)}
              />
            );
          })()
        : null}
      <TeamFormModal
        open={surface.administration && teamModalOpen}
        title="New Team"
        submitLabel="Create Team"
        onSubmit={(values) => {
          setTeamModalOpen(false);
          void hookCreateTeam(values).then((team) => {
            if (team) go({ kind: 'team', id: team.id });
          });
        }}
        onCancel={() => setTeamModalOpen(false)}
      />
      {searchOpen ? (
        <ExplorerSearch
          {...searchPanelSources({ documents: liveDocs, folders, shared, teams, teamDocuments })}
          teamFolders={teamFolders}
          onSelectDocument={(id) => {
            assignAppLocation(`/document/${id}`);
          }}
          onSelectShared={(id, shareCode) => {
            // Non-owners can only open the document on the visitor URL.
            assignAppLocation(`/document/${id}?s=${encodeURIComponent(shareCode)}`);
          }}
          onSelectFolder={(id) => {
            go({ kind: 'folder', id });
            setSearchOpen(false);
          }}
          onSelectTeam={(id) => {
            go({ kind: 'team', id });
            setSearchOpen(false);
          }}
          onSelectTeamFolder={(teamId, folderId) => {
            // Full load rather than go(): the team page reads the
            // folder deep-link param at mount (docs/specs/013-workspace/team-shared-documents.md).
            assignAppLocation(teamFolderPath(teamId, folderId));
          }}
          settings={surface.settings}
          onSelectSetting={(categoryId, rowKey) => {
            setSettingsFocus({ categoryId, rowKey });
            setSettingsOpen(true);
          }}
          onClose={() => setSearchOpen(false)}
        />
      ) : null}

      {surface.settings && settingsOpen ? (
        <SettingsDialog
          settings={prefs}
          onChange={(next) => {
            // The row built `next` on this render's preferences; only its change is written, onto
            // the freshest, so another tab's change since is kept. The cache drives `prefs`.
            commitUserPreferences(prefs, next, ownerId);
          }}
          ownerId={ownerId}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsFocus(null);
            setSettingsCategory(null);
            setSettingsSection(null);
            dropSettingsLink();
          }}
          focus={settingsFocus}
          initialCategoryId={settingsCategory}
          initialSectionId={settingsSection}
        />
      ) : null}
    </div>
  );
}
