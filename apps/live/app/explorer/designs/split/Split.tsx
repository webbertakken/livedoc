'use client';

// Split (docs/specs/013-workspace/explorer-designs.md "Split"): found by where. The menu, one list that stays put, and
// the chosen document large beside it; nothing scrolls but the list and the preview.
import './split.css';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Brand, useMediaQuery } from '@livedoc/ui';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { useExplorer } from '../../ExplorerContext';
import { FileDropZone } from '../../file-drop/FileDropZone';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { HamburgerIcon } from '../../PaneHeader';
import { SectionsDrawer } from '../../SectionsDrawer';
import { PaneHistoryDialog } from '../../PaneHistoryDialog';
import { usePaneModel, type PaneModel } from '../../usePaneModel';
import type { SelectedNode } from '../../views';
import { BarAccount } from '../kit/BarAccount';
import { BarSearch } from '../kit/BarSearch';
import { BAR_BUTTON, DesignMenu } from '../kit/DesignMenu';
import { useListState } from '../kit/ListState';
import { SectionPage } from '../kit/LazySectionPage';
import { SelectionDock } from '../kit/SelectionDock';
import { useDesignList, type DesignList } from '../kit/useDesignList';
import { PREVIEWS, setActiveDocument, useActiveDocument } from './active';
import { ContentsList } from './ContentsList';
import { inLibrary } from './library';
import { LibraryTabs } from './LibraryTabs';
import { MostUsedLine } from './MostUsedLine';
import { PlacesMenu } from './PlacesMenu';
import { Preview } from './Preview';

/** The places that hold folders, and so list what is in them. */
const SPACES = new Set<SelectedNode['kind']>(['all', 'folder', 'team']);

export function Split() {
  const { selected, mobileNavOpen, setMobileNavOpen } = useExplorer();
  const list = useDesignList();
  const place = useMemo(
    () =>
      selected.kind === 'team'
        ? { teamId: selected.id, ...(list.teamFolderId ? { folderId: list.teamFolderId } : {}) }
        : // A folder names its own place; anywhere else a new document goes where new ones go.
          selected.kind === 'folder'
          ? undefined
          : {},
    [selected, list.teamFolderId],
  );
  const pane = usePaneModel({ documents: list.documents, ...(place ? { place } : {}) });
  const state = useListState(list, pane.imports.toolbar);
  const placeKey = `${selected.kind}:${'id' in selected ? (selected.id ?? '') : ''}:${list.teamFolderId ?? ''}`;
  useShownDocument(list, placeKey);
  const home = selected.kind === 'home' && !list.narrowed;
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-50">
      {pane.imports.dialogs}
      {pane.tagsPage.dialog}
      <SplitBar pane={pane} />
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Places"
          className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-slate-50 px-2 py-2 md:flex dark:border-slate-700 dark:bg-slate-950"
        >
          <PlacesMenu />
        </aside>
        {mobileNavOpen ? (
          <SectionsDrawer onClose={() => setMobileNavOpen(false)}>
            <PlacesMenu />
          </SectionsDrawer>
        ) : null}
        <main data-explorer-pane="" className="relative flex min-w-0 flex-1 flex-col">
          <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={placeKey}>
            {inLibrary(selected.kind) ? <LibraryTabs /> : null}
            {list.lists ? (
              <>
                {home && !state ? <MostUsedLine documents={list.documents} pane={pane} /> : null}
                <div className="flex min-h-0 flex-1">
                  <ContentsList
                    list={list}
                    pane={pane}
                    placeKey={placeKey}
                    isSpace={SPACES.has(selected.kind) && !list.narrowed}
                    state={state}
                  />
                  <Preview list={list} pane={pane} />
                </div>
              </>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
                  <SectionPage pane={pane} />
                </div>
              </div>
            )}
          </AreaErrorBoundary>
          <FileDropZone />
        </main>
      </div>
      <SelectionDock pane={pane} />
      <PaneHistoryDialog pane={pane} />
    </div>
  );
}

/** A place opens on its first document, and one that leaves the list hands the preview to the first again. */
function useShownDocument(list: DesignList, placeKey: string): void {
  const { loading } = useExplorer();
  const previews = useMediaQuery(PREVIEWS);
  const active = useActiveDocument();
  const listed = useMemo(() => new Set(list.documents.map((d) => d.id)), [list.documents]);
  const first = list.documents[0]?.id ?? null;
  const key = `${placeKey}:${list.origin}`;
  const shownFor = useRef('');
  useLayoutEffect(() => {
    if (loading) return;
    if (shownFor.current === key && active !== null && listed.has(active)) return;
    shownFor.current = key;
    setActiveDocument(previews ? first : null);
  }, [key, loading, active, listed, first, previews]);
}

function SplitBar({ pane }: { pane: PaneModel }) {
  const { selected, createFolder, setMobileNavOpen } = useExplorer();
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 border-b border-slate-200 bg-slate-50 px-3 md:h-12 md:flex-nowrap dark:border-slate-700 dark:bg-slate-950">
      <button
        type="button"
        aria-label="Places"
        onClick={() => setMobileNavOpen(true)}
        className={`${BAR_BUTTON} md:hidden`}
      >
        <HamburgerIcon />
      </button>
      <div className="flex h-12 items-center md:w-52">
        <Brand href="/" size="sm" />
      </div>
      <div className="order-last w-full pb-2 md:order-none md:mx-auto md:w-96 md:pb-0">
        <BarSearch />
      </div>
      <div className="ml-auto flex items-center gap-1 md:ml-0">
        {pane.newDocumentPlace ? (
          <NewDocumentButton
            place={pane.newDocumentPlace}
            onCreateFolder={
              pane.offers.newFolder
                ? () => void createFolder(selected.kind === 'folder' ? selected.id : null)
                : undefined
            }
            folderLabel={selected.kind === 'folder' ? 'New Subfolder' : 'New Folder'}
          />
        ) : null}
        <DesignMenu pane={pane} />
        <BarAccount />
      </div>
    </header>
  );
}
