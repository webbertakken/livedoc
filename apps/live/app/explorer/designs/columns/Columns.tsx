'use client';

// Columns (docs/specs/013-workspace/explorer-designs.md "Columns"): found by where. Places, folders and documents side
// by side on one screen, the last column a preview; nothing scrolls but the columns.
import './columns.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Brand, ChevronLeftIcon } from '@livedoc/ui';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { useExplorer } from '../../ExplorerContext';
import { FileDropZone } from '../../file-drop/FileDropZone';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { HamburgerIcon } from '../../PaneHeader';
import { SectionsDrawer } from '../../SectionsDrawer';
import { PaneHistoryDialog } from '../../PaneSections';
import { MY_DOCUMENTS_EXPAND_KEY } from '../../sidebar/sidebar-structure';
import { usePaneModel, type PaneModel } from '../../usePaneModel';
import type { SelectedNode } from '../../views';
import { BarAccount } from '../kit/BarAccount';
import { BarSearch } from '../kit/BarSearch';
import { BAR_BUTTON, DesignMenu } from '../kit/DesignMenu';
import { useListState } from '../kit/ListState';
import { SectionPage } from '../kit/SectionPage';
import { SelectionDock } from '../kit/SelectionDock';
import { useDesignList, type DesignList } from '../kit/useDesignList';
import { usePlaceCrumbs } from '../kit/usePlaceCrumbs';
import { hasPreview, setActiveDocument, useActiveDocument } from './active';
import { columnKeys, focusFirstRow } from './column-keys';
import { FolderColumnView } from './FolderColumnView';
import { ListColumn } from './ListColumn';
import { Home, MostUsed } from './Home';
import { inLibrary } from './library';
import { LibraryColumn } from './LibraryColumn';
import { PlacesMenu } from './PlacesMenu';
import { useQuickView } from './quick-view';
import { Preview } from './Preview';
import { useFolderColumns } from './useColumns';

export function Columns() {
  const { selected, loading, mobileNavOpen, setMobileNavOpen, folderById, expanded } =
    useExplorer();
  const list = useDesignList();
  // The folder picked in the menu, which the columns start from; the address has moved by the time the press ends.
  // Arrived by a link, they start from the folder itself when the menu already shows it.
  const [from, setFrom] = useState<string | null | undefined>(undefined);
  if (from === undefined && !loading) setFrom(folderShownInMenu(selected, folderById, expanded));
  const onPick = () => {
    setFrom(folderInAddress());
    // Home pressed again is Home as it opens.
    if (selected.kind === 'home') setActiveDocument(null);
  };
  const columns = useFolderColumns(list, from ?? null);
  const leaf = columns?.at(-1);
  const documents = leaf ? leaf.documents : list.documents;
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
  const pane = usePaneModel({ documents, ...(place ? { place } : {}) });
  const state = useListState(
    leaf ? { ...list, bare: false, documents, folders: leaf.folders } : list,
    pane.imports.toolbar,
  );
  const placeKey = `${selected.kind}:${'id' in selected ? (selected.id ?? '') : ''}:${list.teamFolderId ?? ''}`;
  const work = useRef<HTMLDivElement>(null);
  const active = useActiveDocument();

  // A list opens on its first document, so the landing shows something at once; a folder opens on itself.
  const view = homeView();
  const home = selected.kind === 'home' && !list.narrowed;
  const first = leaf || (home && view !== 'line') ? null : (documents[0]?.id ?? null);
  const quick = useQuickView(list, 0, 16);
  const shownFor = useRef('');
  useEffect(() => {
    const key = `${placeKey}:${list.origin}`;
    if (loading || shownFor.current === key) return;
    shownFor.current = key;
    setActiveDocument(hasPreview() ? first : null);
  }, [placeKey, list.origin, loading, first]);

  // The column a folder opened comes into view, and takes the focus the folder had.
  const depth = columns?.length ?? 0;
  const before = useRef(depth);
  useLayoutEffect(() => {
    const strip = work.current?.querySelector('[data-strip]');
    if (strip) strip.scrollLeft = strip.scrollWidth;
    const deeper = depth > before.current;
    before.current = depth;
    if (deeper && document.activeElement?.closest('[data-column]'))
      focusFirstRow([...document.querySelectorAll('[data-column]')].at(-1));
  }, [placeKey, depth]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-50">
      {pane.imports.dialogs}
      {pane.tagsPage.dialog}
      <ColumnsBar pane={pane} />
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Places"
          className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-slate-50 px-2 py-2 md:flex dark:border-slate-700 dark:bg-slate-950"
        >
          <PlacesMenu onPick={onPick} />
        </aside>
        {mobileNavOpen ? (
          <SectionsDrawer onClose={() => setMobileNavOpen(false)}>
            <PlacesMenu onPick={onPick} />
          </SectionsDrawer>
        ) : null}
        <main
          ref={work}
          data-explorer-pane=""
          className="relative flex min-w-0 flex-1 max-md:flex-col"
          onKeyDown={(e) =>
            columnKeys(e, () =>
              document
                .querySelector<HTMLElement>('[data-places] [role="treeitem"][aria-selected="true"]')
                ?.focus(),
            )
          }
        >
          <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={placeKey}>
            {inLibrary(selected.kind) ? <LibraryColumn /> : null}
            {home && view === 'pictures' ? (
              <Home list={list} pane={pane} state={state} />
            ) : home && view === 'line' && !state ? (
              <div className="flex min-w-0 flex-1 flex-col">
                <MostUsed documents={quick.mostUsed} pane={pane} look="line" />
                <div className="flex min-h-0 flex-1">
                  <ListColumn list={list} pane={pane} state={state} />
                  <Preview list={list} columns={columns} pane={pane} />
                </div>
              </div>
            ) : !list.lists ? (
              <div className="min-w-0 flex-1 overflow-y-auto">
                <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
                  <SectionPage pane={pane} />
                </div>
              </div>
            ) : (
              <>
                {columns ? (
                  <div
                    data-strip=""
                    className="flex min-w-0 shrink-0 overflow-x-auto max-md:w-full md:max-w-[calc(100%-22rem)] max-lg:md:max-w-full"
                  >
                    {columns.map((column, i) => (
                      <FolderColumnView
                        key={column.key}
                        column={column}
                        pane={pane}
                        last={i === columns.length - 1}
                      />
                    ))}
                  </div>
                ) : (
                  <ListColumn key={placeKey} list={list} pane={pane} state={state} />
                )}
                {home && active === null && !state ? (
                  <div className="hidden min-w-0 flex-1 overflow-y-auto lg:block">
                    <MostUsed documents={quick.mostUsed} pane={pane} look="grid" />
                  </div>
                ) : null}
                <Preview
                  list={list}
                  columns={columns}
                  pane={pane}
                  {...(home ? { back: 'Most Used' } : {})}
                />
              </>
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

/** The folder the address names, a team's among them; none at a space's root or anywhere else. */
function folderInAddress(): string | null {
  const { pathname, searchParams } = new URL(window.location.href);
  return searchParams.get(pathname.startsWith('/explorer/team') ? 'folder' : 'id');
}

/** The folder shown, when every step down to it stands open in the menu. */
function folderShownInMenu(
  selected: SelectedNode,
  folderById: ReadonlyMap<string, { parentId: string | null }>,
  expanded: ReadonlySet<string>,
): string | null {
  if (selected.kind !== 'folder' || !expanded.has(MY_DOCUMENTS_EXPAND_KEY)) return null;
  const seen = new Set<string>();
  let parent = folderById.get(selected.id)?.parentId ?? null;
  while (parent && !seen.has(parent)) {
    if (!expanded.has(parent)) return null;
    seen.add(parent);
    parent = folderById.get(parent)?.parentId ?? null;
  }
  return selected.id;
}

/** TEMPORARY, until one is chosen: which quick view Home draws. */
function homeView(): 'pictures' | 'beside' | 'line' {
  const view = window.localStorage.getItem('livedoc:v2:columns-home');
  return view === 'pictures' || view === 'line' ? view : 'beside';
}

function ColumnsBar({ pane }: { pane: PaneModel }) {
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

/** On a phone, the way back to the column before this one. */
export function ColumnBack({ list }: { list: Pick<DesignList, 'teamFolderId' | 'narrowed'> }) {
  const { crumbs } = usePlaceCrumbs(list);
  const back = crumbs.at(-1);
  if (!back) return null;
  return (
    <button
      type="button"
      onClick={back.open}
      className="flex min-h-11 w-full items-center gap-1 border-b border-slate-200 px-3 text-body text-brand-700 md:hidden dark:border-slate-700 dark:text-brand-300"
    >
      <ChevronLeftIcon size={16} />
      {back.name}
    </button>
  );
}
