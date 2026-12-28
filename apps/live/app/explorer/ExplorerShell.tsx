'use client';

import { LocalMovePrompt } from '@/components/dialogs/LocalMovePrompt';
import dynamic from 'next/dynamic';
import { useEffect, type ReactNode } from 'react';
import { useAccessEndedToast } from './useAccessEndedToast';
import { useSearchShortcut } from '@/hooks/ui/useSearchShortcut';
import { prefetchWhenIdle } from '@/lib/idle-prefetch';
import { afterExplorerSettled, markExplorerSettled, settlesWithItsLists } from './explorer-settled';
import { CustomThemeProvider } from '@/components/primitives/CustomThemeProvider';
import { ShapeLibraryProvider } from '@/components/primitives/ShapeLibraryProvider';
import { DocumentTagsProvider } from '@/components/tags/DocumentTagsProvider';
import { fetchDesignCode, loadClassicFrame } from './designs/design-code';
import { DesignSurface } from './designs/DesignSurface';
import { useExplorerDesign } from './designs/explorer-design';
import { ExplorerProvider, useExplorer } from './ExplorerContext';
import { EXPLORER_SEARCH_CODE } from './explorer-search-code';
import { FileDropProvider } from './file-drop/FileDropContext';
import { PlaceMenuArea } from './place-menu/PlaceMenuArea';
import { useNewFolderHere } from './place-menu/useNewFolderHere';
import { ShellOverlays } from './ShellOverlays';
import { useExplorerState } from './useExplorerState';
import { explorerSurfaceFlags, useExplorerSurface } from './explorer-surface';
import { bindNewDocumentCreator } from '@/lib/new-document/new-document-creator';

const ClassicFrame = dynamic(loadClassicFrame, { ssr: false });

// The Explorer's shell (docs/specs/013-workspace/folders.md): the state every design draws from
// (docs/specs/013-workspace/explorer-designs.md), the frame of the design in use, and the
// overlays above it, wrapped around whichever /explorer/<section> route
// page is active. Rendered by app/explorer/layout.tsx so the chrome —
// and all the state behind it — persists across section navigations;
// only the right pane (children) changes.
export function ExplorerShell({ children }: { children: ReactNode }) {
  const state = useExplorerState();
  const surface = explorerSurfaceFlags(useExplorerSurface());
  // Asked for before the account settles, so the design is there by the time it does.
  const design = useExplorerDesign();
  useEffect(() => fetchDesignCode(design), [design]);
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
  const { setSearchOpen, selected, loading } = useExplorer();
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

  // Classic draws the route's own page inside its frame; every other design draws the whole surface from the state,
  // so moving between places never waits for a page. The page is there all the same, drawing nothing: a retired
  // address and a signed-out invite are sent on by theirs.
  const design = useExplorerDesign();
  const newFolder = useNewFolderHere();
  return (
    <>
      <PlaceMenuArea newFolder={newFolder}>
        {design === 'classic' ? (
          <ClassicFrame>{children}</ClassicFrame>
        ) : (
          <>
            <DesignSurface design={design} />
            <div hidden>{children}</div>
          </>
        )}
      </PlaceMenuArea>
      <ShellOverlays />
    </>
  );
}
