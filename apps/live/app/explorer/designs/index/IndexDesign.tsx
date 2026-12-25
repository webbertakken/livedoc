'use client';

// Index (docs/specs/013-workspace/explorer-designs.md "Index"): found by what it is called. A field that always
// listens, over one dense table that answers.
import './index-design.css';
import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { Brand } from '@livedoc/ui';
import { AreaErrorBoundary } from '@/components/primitives/AreaErrorBoundary';
import { useIsMobileViewport } from '@/hooks/ui/useIsMobileViewport';
import { useExplorer } from '../../ExplorerContext';
import { FileDropZone } from '../../file-drop/FileDropZone';
import type { LensFieldLook } from '../../lens/LensField';
import { NewDocumentButton } from '../../new-document/NewDocumentButton';
import { HamburgerIcon } from '../../PaneHeader';
import { PaneHistoryDialog } from '../../PaneHistoryDialog';
import { usePaneModel, type PaneModel } from '../../usePaneModel';
import { BarAccount } from '../kit/BarAccount';
import { BarSearch } from '../kit/BarSearch';
import { BAR_BUTTON, DesignMenu } from '../kit/DesignMenu';
import { DropShelf } from '../kit/DropShelf';
import { useListState } from '../kit/ListState';
import { SectionPage } from '../kit/LazySectionPage';
import { SelectionDock } from '../kit/SelectionDock';
import { useDesignList } from '../kit/useDesignList';
import { useScrollPlaces } from '../kit/useScrollPlaces';
import { IndexPreview } from './IndexPreview';
import { IndexRail } from './IndexRail';
import { IndexTable } from './IndexTable';
import { NothingCalled } from './NothingCalled';
import { useIndexRows } from './useIndexRows';
import { useTypeAnywhere } from './useTypeAnywhere';

const FIELD: LensFieldLook = {
  wrap: 'relative w-full',
  box: 'h-12 gap-3 border-b-2 border-slate-900 bg-transparent px-1 dark:border-slate-300',
  glyph: 20,
  input: 'text-name',
};

export function IndexDesign() {
  const { selected, loading, lens } = useExplorer();
  const list = useDesignList();
  const place = useMemo(
    () =>
      selected.kind === 'team'
        ? { teamId: selected.id, ...(list.teamFolderId ? { folderId: list.teamFolderId } : {}) }
        : selected.kind === 'home'
          ? {}
          : undefined,
    [selected, list.teamFolderId],
  );
  const index = useIndexRows(list);
  // What is typed is answered from the top.
  const typed = useRef(lens.input);
  useEffect(() => {
    if (typed.current === lens.input) return;
    typed.current = lens.input;
    window.scrollTo(0, 0);
  }, [lens.input]);
  const pane = usePaneModel({ documents: index.documents, ...(place ? { place } : {}) });
  const listState = useListState(list, pane.imports.toolbar);
  // The words as typed: what a document nobody has made yet would be called.
  const called = lens.parsed.terms.flatMap((t) => (t.kind === 'text' ? t.raw : [])).join(' ');
  const state =
    !loading && called && list.narrowed && list.counts.all === 0 ? (
      <NothingCalled name={called} place={pane.newDocumentPlace ?? {}} />
    ) : (
      listState
    );
  const placeKey = `${selected.kind}:${'id' in selected ? (selected.id ?? '') : ''}:${list.teamFolderId ?? ''}`;
  const root = useRef<HTMLDivElement>(null);
  useScrollPlaces(placeKey, !loading);
  useTypeAnywhere(root);

  // The field keeps the caret; what it does not use itself moves through the rows.
  const onFieldKeys = (e: KeyboardEvent) => {
    if (e.defaultPrevented || !(e.target as Element).matches('input[role="combobox"]')) return;
    const move = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10 }[e.key];
    if (move) {
      e.preventDefault();
      index.move(move);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) index.peekActive();
      else index.openActive(e.ctrlKey || e.metaKey);
    } else if (e.key === 'Escape' && lens.input !== '') {
      e.preventDefault();
      lens.setInput('');
    }
  };

  return (
    <div
      ref={root}
      onKeyDown={onFieldKeys}
      className="min-h-dvh bg-white pb-24 text-slate-900 dark:bg-slate-900 dark:text-slate-50"
    >
      {pane.imports.dialogs}
      {pane.tagsPage.dialog}
      <IndexBar pane={pane} />
      <div className="mx-auto flex max-w-[92rem] gap-6 px-4 sm:px-6">
        <IndexRail list={list} />
        <main data-explorer-pane="" className="relative min-w-0 flex-1 pt-4">
          <AreaErrorBoundary area="ExplorerPane" fallback="panel" resetKey={placeKey}>
            {list.lists ? (
              <IndexTable list={list} index={index} pane={pane} state={state} />
            ) : (
              <SectionPage pane={pane} />
            )}
          </AreaErrorBoundary>
          <FileDropZone />
        </main>
        {list.lists && !state && !loading ? <IndexPreview index={index} pane={pane} /> : null}
      </div>
      <SelectionDock pane={pane} />
      <DropShelf />
      <PaneHistoryDialog pane={pane} />
    </div>
  );
}

function IndexBar({ pane }: { pane: PaneModel }) {
  const { selected, createFolder, setMobileNavOpen } = useExplorer();
  const phone = useIsMobileViewport();
  // The caret waits in the field where there is a keyboard; on a phone that would raise one over the list.
  return (
    <header className="sticky top-0 z-[var(--z-chrome)] bg-white dark:bg-slate-900">
      <div className="mx-auto flex max-w-[92rem] flex-wrap items-center gap-x-2 px-4 pt-2 sm:gap-x-6 sm:px-6 md:flex-nowrap">
        <div className="flex h-12 shrink-0 items-center gap-1 lg:w-52">
          <button
            type="button"
            aria-label="Places"
            onClick={() => setMobileNavOpen(true)}
            className={`${BAR_BUTTON} -ml-2 sm:hidden`}
          >
            <HamburgerIcon />
          </button>
          <Brand href="/" size="md" />
        </div>
        <div className="order-last w-full min-w-0 md:order-none md:flex-1">
          <BarSearch look={FIELD} autoFocus={!phone} />
        </div>
        <div className="ml-auto flex shrink-0 items-center justify-end gap-1 md:ml-0 xl:w-80 2xl:w-96">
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
      </div>
    </header>
  );
}
