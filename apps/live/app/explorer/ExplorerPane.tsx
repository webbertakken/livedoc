'use client';

import { TimelineControls } from '@livedoc/ui';
import { CardView } from './CardView';
import { DetailsView } from './details/DetailsView';
import { useExplorer } from './ExplorerContext';
import { PaneLensBar } from './lens/PaneLensBar';
import { TitleHighlightProvider } from './lens/TitleHighlight';
import { PaneHistoryDialog, PaneSections } from './PaneSections';
// Drawn in the same commit as the selection that shows it: loaded later, the bar would push the list down under the
// pointer of someone already dragging (explorer-selection.md "Acting on the selection").
import { SelectionBar } from './SelectionBar';
import { usePaneModel } from './usePaneModel';
import { ViewInfo } from './ViewInfo';
import { ListView, PaneHeader } from './views';

// The three layouts of a browse section, by the toggle.
const VIEW_COMPONENTS = { list: ListView, card: CardView, details: DetailsView } as const;

// The right pane for whichever /explorer/<section> route is active, in the Classic design:
// PaneHeader (title, breadcrumb, contextual CTAs) + the section's
// content. One component for every route page so the sections can't
// drift apart visually — each page under /explorer just renders this.
export function ExplorerPane() {
  const {
    selected,
    paneTitle,
    paneCrumbs,
    paneContent,
    lens,
    lensResult,
    setMobileNavOpen,
    createFolder,
    deleteDocuments,
    openMovePickerForDocuments,
  } = useExplorer();
  const pane = usePaneModel();
  const { tagsPage, offers, selection, documentViewProps } = pane;
  // List, Card and Details take the SAME props, so the toggle only picks the component.
  const ViewComponent = VIEW_COMPONENTS[pane.listMode];

  return (
    // The lens's words marked in every listed name (explorer-filters.md "Matching").
    <TitleHighlightProvider text={lensResult.text}>
      {pane.imports.dialogs}
      {tagsPage.dialog}
      <PaneHeader
        title={pane.teamNotFound ? '' : (tagsPage.title ?? paneTitle)}
        crumbs={pane.teamNotFound ? [] : (tagsPage.crumbs ?? paneCrumbs)}
        onOpenNav={() => setMobileNavOpen(true)}
        helpArticle={pane.sectionHelp}
        headerActions={
          selected.kind === 'timeline' || offers.importFrom || tagsPage.headerActions ? (
            <>
              {selected.kind === 'timeline' ? (
                <TimelineControls controls={pane.timeline.controls} />
              ) : null}
              {offers.importFrom ? pane.imports.toolbar : null}
              {tagsPage.headerActions}
            </>
          ) : undefined
        }
        viewMode={pane.viewMode}
        onSetViewMode={pane.viewMode ? pane.setViewMode : undefined}
        newDocumentPlace={pane.newDocumentPlace}
        onCreateFolder={
          offers.newFolder
            ? () => void createFolder(selected.kind === 'folder' ? selected.id : null)
            : undefined
        }
        folderLabel={selected.kind === 'folder' ? 'New Subfolder' : 'New Folder'}
      />

      {/* A view the app gathers explains itself under the breadcrumb. */}
      <ViewInfo selected={selected} />
      {/* The lens's chips and live region (explorer-filters.md "The chip row"). */}
      {selection.size > 1 ? (
        <SelectionBar
          count={selection.size}
          sharedInSelection={pane.sharedInSelection}
          onMove={(anchor) => openMovePickerForDocuments(selection.ids, anchor)}
          onTrash={() => {
            const ids = selection.ids;
            selection.clear();
            void deleteDocuments(ids);
          }}
          onClear={pane.clearSelection}
        />
      ) : lens.view !== null ? (
        <PaneLensBar
          showIssues={!(lensResult.active && lensResult.shown === 0 && !lensResult.empty)}
        />
      ) : null}

      <PaneSections
        pane={pane}
        // A tag gathers personal and team documents, so whose each is varies (the Owner column).
        renderDocuments={(documents) => (
          <ViewComponent {...documentViewProps} folders={[]} documents={documents} showOwner />
        )}
        renderList={() => (
          <ViewComponent
            {...documentViewProps}
            folders={paneContent.folders}
            documents={paneContent.documents}
            // Owner column (desktop): the views that mix personal, team and shared rows
            // (docs/specs/013-workspace/team-shared-documents.md) are the ones where ownership varies.
            showOwner={selected.kind === 'recent' || selected.kind === 'search'}
          />
        )}
      />
      <PaneHistoryDialog pane={pane} />
    </TitleHighlightProvider>
  );
}
